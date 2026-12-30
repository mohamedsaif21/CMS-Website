import { randomUUID } from "node:crypto";

import {
  Prisma,
  type MediaAsset,
  type PrismaClient,
} from "../../generated/prisma/client";
import { prisma as defaultPrisma } from "../db";
import { getImageKitClient } from "./client.impl";
import { getImageKitMediaConfig, type ImageKitMediaConfig } from "./config";
import { acquireMediaAssetAdvisoryLock } from "./media-asset-lock";
import { verifyMediaReferences } from "./media-reference-verification";
import {
  isRecord,
  parseConfiguredEndpoint,
  validateRegisteredAssetIdentity,
  verifyRegisteredUploadResponse,
} from "./registered-identity";
import { RegisteredUploadVerificationError } from "./upload-errors";

export const MEDIA_CLEANUP_DEFAULT_BATCH_SIZE = 20;
export const MEDIA_CLEANUP_MAX_BATCH_SIZE = 20;
export const MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS = 3;
export const MEDIA_CLEANUP_DEFAULT_STALE_CLAIM_MS = 5 * 60 * 1000;
export const MEDIA_CLEANUP_DEFAULT_PROVIDER_TIMEOUT_MS = 15_000;

const MAX_TRANSACTION_ATTEMPTS = 5;
const CMS_REFERENCE_SCAN_PER_MODEL = 100;
const MAX_LEGACY_REFERENCE_ANOMALIES = 50;

type InFlightProviderDelete = {
  settled: boolean;
  promise: Promise<unknown>;
};

const inFlightProviderDeletes = new Map<string, InFlightProviderDelete>();

export type MediaCleanupProviderOptions = {
  maxRetries: 0;
  timeout: number;
  signal: AbortSignal;
};

export type MediaCleanupProvider = {
  delete(fileId: string, options: MediaCleanupProviderOptions): Promise<unknown>;
  get(fileId: string, options: MediaCleanupProviderOptions): Promise<unknown>;
};

export type MediaCleanupOptions = {
  dryRun?: boolean;
  batchSize?: number;
  staleClaimMs?: number;
  providerTimeoutMs?: number;
};

export type MediaCleanupDeps = {
  db?: PrismaClient;
  provider?: MediaCleanupProvider;
  config?: ImageKitMediaConfig | (() => ImageKitMediaConfig);
  now?: () => Date;
};

export type MediaCleanupErrorCode = "MEDIA_CLEANUP_INVALID_INPUT";

export class MediaCleanupError extends Error {
  readonly code: MediaCleanupErrorCode;

  constructor(code: MediaCleanupErrorCode, message: string) {
    super(message);
    this.name = "MediaCleanupError";
    this.code = code;
  }
}

export type MediaCleanupAnomalyCode =
  | "INVALID_REGISTERED_IDENTITY"
  | "REFERENCED_ASSET_PROTECTED"
  | "DELETE_RETRY_EXHAUSTED"
  | "INCONSISTENT_CLAIM_STATE"
  | "PROVIDER_IDENTITY_MISMATCH"
  | "UNEXPECTED_ATTACHED_STATE"
  | "UNREGISTERED_CMS_REFERENCE";

export type MediaCleanupItemOutcome =
  | "planned"
  | "deleted"
  | "already_absent"
  | "reconciled_deleted"
  | "retry_scheduled"
  | "retry_exhausted"
  | "uncertain_pending"
  | "skipped_claimed"
  | "skipped_ineligible"
  | "skipped_referenced"
  | "skipped_invalid_identity"
  | "stale_reconcile_deferred"
  | "failed_error";

export type MediaCleanupErrorInfo = {
  name: string;
  status?: number;
  code?: string;
};

export type MediaCleanupAnomaly = {
  code: MediaCleanupAnomalyCode;
  assetId?: string;
  fileKey?: string;
  source?: string;
  sourceId?: string;
  message: string;
  referenceCounts?: Record<string, number>;
};

export type MediaCleanupItemResult = {
  assetId: string;
  fileKey: string;
  initialStatus: string;
  outcome: MediaCleanupItemOutcome;
  plannedAction?: "delete" | "reconcile_stale";
  deleteAttempts: number;
  providerDeleteCalls: number;
  providerGetCalls: number;
  error?: MediaCleanupErrorInfo;
  message: string;
};

export type MediaCleanupReport = {
  dryRun: boolean;
  batchSize: number;
  maxDeleteAttempts: number;
  staleClaimMs: number;
  providerTimeoutMs: number;
  scanned: {
    deletePending: number;
    expiredPending: number;
    staleDeleting: number;
    activeDeletingSkipped: number;
  };
  selected: number;
  counts: Record<MediaCleanupItemOutcome, number>;
  providerDeleteCalls: number;
  providerGetCalls: number;
  items: MediaCleanupItemResult[];
  anomalies: MediaCleanupAnomaly[];
};

type NormalizedOptions = {
  dryRun: boolean;
  batchSize: number;
  staleClaimMs: number;
  providerTimeoutMs: number;
};

type ClaimFreshResult =
  | {
      kind: "skip";
      outcome: MediaCleanupItemOutcome;
      message: string;
      deleteAttempts: number;
      rotate?: boolean;
      anomaly?: Omit<MediaCleanupAnomaly, "assetId" | "fileKey">;
    }
  | {
      kind: "claimed";
      asset: MediaAsset;
      priorStatus: "DELETE_PENDING" | "PENDING";
      priorExpiresAt: Date | null;
    };

type ReclaimStaleResult =
  | {
      kind: "skip";
      outcome: MediaCleanupItemOutcome;
      message: string;
      deleteAttempts: number;
      rotate?: boolean;
      anomaly?: Omit<MediaCleanupAnomaly, "assetId" | "fileKey">;
    }
  | { kind: "reclaimed"; asset: MediaAsset };

type ReserveAttemptResult =
  | {
      kind: "skip";
      outcome: MediaCleanupItemOutcome;
      message: string;
      deleteAttempts: number;
      anomaly?: Omit<MediaCleanupAnomaly, "assetId" | "fileKey">;
    }
  | { kind: "reserved"; asset: MediaAsset };

type FinalizeResult = {
  finalized: boolean;
  deleteAttempts: number;
  totalReferences: number;
  referenceCounts?: Record<string, number>;
};

type ReleaseResult = {
  released: boolean;
  deleteAttempts: number;
};

type FinalizeOutcomeLabel = "deleted" | "already_absent" | "reconciled_deleted";

type ClassifiedProviderFailure = {
  kind: "not_found" | "timeout" | "network" | "server" | "rate_limit" | "rejected" | "unknown";
  uncertain: boolean;
  info: MediaCleanupErrorInfo;
};

const defaultProvider: MediaCleanupProvider = {
  delete: (fileId, options) => getImageKitClient().files.delete(fileId, options),
  get: (fileId, options) => getImageKitClient().files.get(fileId, options),
};

class ProviderCallTimeoutError extends Error {
  constructor(label: string) {
    super(`Media provider ${label} call timed out`);
    this.name = "ProviderCallTimeoutError";
  }
}

function invalidOptions(message: string): MediaCleanupError {
  return new MediaCleanupError("MEDIA_CLEANUP_INVALID_INPUT", message);
}

function normalizeOptions(options: MediaCleanupOptions | undefined): NormalizedOptions {
  const input = options ?? {};
  if (typeof input !== "object" || input === null) {
    throw invalidOptions("Media cleanup options must be an object");
  }
  if (input.dryRun !== undefined && typeof input.dryRun !== "boolean") {
    throw invalidOptions("dryRun must be a boolean when provided");
  }
  const batchSize = input.batchSize ?? MEDIA_CLEANUP_DEFAULT_BATCH_SIZE;
  if (
    typeof batchSize !== "number" ||
    !Number.isInteger(batchSize) ||
    batchSize < 1 ||
    batchSize > MEDIA_CLEANUP_MAX_BATCH_SIZE
  ) {
    throw invalidOptions(
      `batchSize must be an integer between 1 and ${MEDIA_CLEANUP_MAX_BATCH_SIZE}`,
    );
  }
  const staleClaimMs = input.staleClaimMs ?? MEDIA_CLEANUP_DEFAULT_STALE_CLAIM_MS;
  if (typeof staleClaimMs !== "number" || !Number.isFinite(staleClaimMs) || staleClaimMs <= 0) {
    throw invalidOptions("staleClaimMs must be a positive finite number");
  }
  const providerTimeoutMs = input.providerTimeoutMs ?? MEDIA_CLEANUP_DEFAULT_PROVIDER_TIMEOUT_MS;
  if (
    typeof providerTimeoutMs !== "number" ||
    !Number.isFinite(providerTimeoutMs) ||
    providerTimeoutMs <= 0
  ) {
    throw invalidOptions("providerTimeoutMs must be a positive finite number");
  }
  if (staleClaimMs <= providerTimeoutMs) {
    throw invalidOptions("staleClaimMs must be strictly greater than providerTimeoutMs so claim leases outlive provider timeouts");
  }
  return { dryRun: input.dryRun !== false, batchSize, staleClaimMs, providerTimeoutMs };
}

function isConflictCode(code: unknown): boolean {
  return code === "P2034" || code === "40001" || code === "40P01";
}

function hasConflictCode(error: unknown, seen = new Set<object>()): boolean {
  if (typeof error !== "object" || error === null || seen.has(error)) {
    return false;
  }
  seen.add(error);
  const record = error as {
    code?: unknown;
    originalCode?: unknown;
    cause?: unknown;
    meta?: {
      code?: unknown;
      driverAdapterError?: {
        code?: unknown;
        originalCode?: unknown;
        cause?: unknown;
      };
    };
  };
  const adapter = record.meta?.driverAdapterError;
  return (
    [
      record.code,
      record.originalCode,
      record.meta?.code,
      adapter?.originalCode,
      adapter?.code,
    ].some(isConflictCode) ||
    hasConflictCode(record.cause, seen) ||
    hasConflictCode(adapter?.cause, seen)
  );
}

async function runCleanupTransaction<T>(
  db: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_TRANSACTION_ATTEMPTS; attempt += 1) {
    try {
      return await db.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
    } catch (error) {
      if (attempt >= MAX_TRANSACTION_ATTEMPTS || !hasConflictCode(error)) {
        throw error;
      }
    }
  }
  throw new Error("Unreachable media cleanup transaction retry state");
}

function statusOf(error: unknown): number | undefined {
  if (!isRecord(error)) return undefined;
  const raw = error.status ?? error.statusCode;
  return typeof raw === "number" && Number.isInteger(raw) && raw >= 100 && raw <= 599
    ? raw
    : undefined;
}

function sanitizeErrorInfo(error: unknown): MediaCleanupErrorInfo {
  let rawName = "";
  if (isRecord(error)) {
    if (typeof error.name === "string" && error.name.length > 0 && error.name !== "Error") {
      rawName = error.name;
    } else if (typeof error.constructor === "function") {
      const ctor = error.constructor as { name?: unknown };
      if (typeof ctor.name === "string" && ctor.name !== "Object") {
        rawName = ctor.name;
      }
    }
  }
  if (!rawName) rawName = "Error";
  const name = rawName.replace(/[^A-Za-z0-9_]/g, "").slice(0, 64) || "Error";
  const info: MediaCleanupErrorInfo = { name };
  const status = statusOf(error);
  if (status !== undefined) info.status = status;
  if (isRecord(error) && typeof error.code === "string" && /^[A-Za-z0-9_]{1,32}$/.test(error.code)) {
    info.code = error.code;
  }
  return info;
}

function classifyProviderError(error: unknown): ClassifiedProviderFailure {
  const info = sanitizeErrorInfo(error);
  const status = statusOf(error);
  const name = error instanceof Error ? error.name : "";
  const message = error instanceof Error ? error.message : "";

  if (status === 404 || name === "NotFoundError") {
    return { kind: "not_found", uncertain: false, info };
  }
  if (
    error instanceof ProviderCallTimeoutError ||
    name === "APIConnectionTimeoutError" ||
    name === "TimeoutError" ||
    name === "AbortError" ||
    name === "ProviderCallTimeoutError" ||
    status === 408 ||
    /timed?\s*out|timeout|aborted/i.test(message)
  ) {
    return { kind: "timeout", uncertain: true, info };
  }
  if (
    name === "APIConnectionError" ||
    name === "FetchError" ||
    /fetch failed|econnreset|enotfound|eai_again|socket hang up|network error|connection error/i.test(
      message,
    )
  ) {
    return { kind: "network", uncertain: true, info };
  }
  if (status === 429) {
    return { kind: "rate_limit", uncertain: false, info };
  }
  if (status !== undefined && status >= 500) {
    return { kind: "server", uncertain: true, info };
  }
  if (status !== undefined && status >= 400) {
    return { kind: "rejected", uncertain: false, info };
  }
  return { kind: "unknown", uncertain: true, info };
}

async function runProviderCall<T>(
  fn: (options: MediaCleanupProviderOptions) => Promise<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const operation = Promise.resolve().then(() =>
    fn({ maxRetries: 0, timeout: timeoutMs, signal: controller.signal }),
  );
  operation.catch(() => {});
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new ProviderCallTimeoutError(label));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function validateIdentitySafe(
  asset: MediaAsset,
  config: ImageKitMediaConfig,
): { ok: true; fileId: string; url: string } | { ok: false; reason: string } {
  if (
    asset.fileId === null ||
    asset.fileId.length === 0 ||
    asset.fileId.length > 255 ||
    asset.fileId !== asset.fileId.trim()
  ) {
    return { ok: false, reason: "Asset fileId is missing or malformed" };
  }
  if (asset.url === null || asset.url.length === 0 || asset.url.length > 2048) {
    return { ok: false, reason: "Asset url is missing or exceeds maximum reference length" };
  }
  try {
    const validated = validateRegisteredAssetIdentity(
      {
        fileKey: asset.fileKey,
        fileName: asset.fileName,
        filePath: asset.filePath,
        destination: asset.destination,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        width: asset.width,
        height: asset.height,
        fileId: asset.fileId,
        url: asset.url,
      },
      config,
    );
    return { ok: true, fileId: validated.fileId, url: asset.url };
  } catch (error) {
    if (error instanceof RegisteredUploadVerificationError) {
      return {
        ok: false,
        reason: `Registered asset identity failed validation (${error.field})`,
      };
    }
    throw error;
  }
}

function matchesProviderFileIdentity(
  response: unknown,
  asset: MediaAsset,
  config: ImageKitMediaConfig,
): boolean {
  if (!isRecord(response) || asset.fileId === null) return false;
  try {
    verifyRegisteredUploadResponse(
      response,
      {
        asset: { fileId: asset.fileId },
        fileKey: asset.fileKey,
        fileName: asset.fileName,
        filePath: asset.filePath,
        validatedImage: {
          sizeBytes: asset.sizeBytes,
          width: asset.width,
          height: asset.height,
        },
      },
      config,
    );
    return true;
  } catch {
    return false;
  }
}

async function rotateSkippedCandidate(
  db: PrismaClient,
  asset: MediaAsset,
): Promise<void> {
  try {
    await db.mediaAsset.updateMany({
      where: {
        id: asset.id,
        status: asset.status,
        deletionClaimId: asset.deletionClaimId,
        updatedAt: asset.updatedAt,
      },
      data: {
        updatedAt: new Date(Math.max(Date.now(), asset.updatedAt.getTime() + 1)),
      },
    });
  } catch {
    return;
  }
}

function toReferenceCounts(counts: Record<string, number>): Record<string, number> {
  return { ...counts };
}

function assetAnomaly(
  code: MediaCleanupAnomalyCode,
  message: string,
  referenceCounts?: Record<string, number>,
): Omit<MediaCleanupAnomaly, "assetId" | "fileKey"> {
  return referenceCounts ? { code, message, referenceCounts } : { code, message };
}

async function claimFreshAsset(
  db: PrismaClient,
  params: {
    assetId: string;
    claimId: string;
    now: Date;
    config: ImageKitMediaConfig;
  },
): Promise<ClaimFreshResult> {
  const { assetId, claimId, now, config } = params;
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const asset = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset) {
      return {
        kind: "skip",
        outcome: "skipped_ineligible",
        message: "Asset no longer exists",
        deleteAttempts: 0,
      };
    }
    const attempts = asset.deleteAttempts;
    if (asset.status !== "DELETE_PENDING" && asset.status !== "PENDING") {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: `Asset status is now ${asset.status}; not eligible for a fresh delete claim`,
        deleteAttempts: attempts,
      };
    }
    if (
      asset.status === "PENDING" &&
      (asset.expiresAt === null || asset.expiresAt.getTime() > now.getTime())
    ) {
      return {
        kind: "skip",
        outcome: "skipped_ineligible",
        message: "PENDING asset is no longer expired",
        deleteAttempts: attempts,
      };
    }
    if (
      asset.deletionClaimId !== null ||
      asset.deletionClaimedAt !== null ||
      asset.deletedAt !== null
    ) {
      return {
        kind: "skip",
        outcome: "skipped_ineligible",
        message: "Asset carries inconsistent claim or deletion timestamp state; claim fields left unchanged",
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly(
          "INCONSISTENT_CLAIM_STATE",
          "DELETE_PENDING or expired PENDING asset has non-null claim fields or deletedAt; manual inspection required",
        ),
      };
    }
    if (attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
      return {
        kind: "skip",
        outcome: "retry_exhausted",
        message: `Asset already reached ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts; no provider call made`,
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly(
          "DELETE_RETRY_EXHAUSTED",
          `Asset exhausted the maximum of ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts`,
        ),
      };
    }
    const identity = validateIdentitySafe(asset, config);
    if (!identity.ok) {
      return {
        kind: "skip",
        outcome: "skipped_invalid_identity",
        message: identity.reason,
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly("INVALID_REGISTERED_IDENTITY", identity.reason),
      };
    }
    const references = await verifyMediaReferences(tx, {
      fileId: identity.fileId,
      url: identity.url,
    });
    if (references.totalMatchingRecords !== 0) {
      return {
        kind: "skip",
        outcome: "skipped_referenced",
        message: "Asset is still referenced by CMS content; deletion aborted",
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly(
          "REFERENCED_ASSET_PROTECTED",
          "Asset matched at least one CMS reference during fresh claim and was not deleted",
          toReferenceCounts(references.counts),
        ),
      };
    }
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: {
        id: asset.id,
        status: asset.status,
        updatedAt: asset.updatedAt,
        fileKey: asset.fileKey,
        fileName: asset.fileName,
        filePath: asset.filePath,
        fileId: asset.fileId,
        url: asset.url,
        expiresAt: asset.expiresAt,
        deleteAttempts: asset.deleteAttempts,
        deletionClaimId: null,
        deletionClaimedAt: null,
        deletedAt: null,
      },
      data: {
        status: "DELETING",
        deletionClaimId: claimId,
        deletionClaimedAt: now,
      },
    });
    if (updated.length !== 1) {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: "Compare-and-swap claim did not match the current row; no provider call made",
        deleteAttempts: attempts,
      };
    }
    return {
      kind: "claimed",
      asset: updated[0],
      priorStatus: asset.status,
      priorExpiresAt: asset.expiresAt,
    };
  });
}

async function reclaimStaleAsset(
  db: PrismaClient,
  params: {
    assetId: string;
    claimId: string;
    now: Date;
    staleCutoff: Date;
    config: ImageKitMediaConfig;
  },
): Promise<ReclaimStaleResult> {
  const { assetId, claimId, now, staleCutoff, config } = params;
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const asset = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.status !== "DELETING") {
      return {
        kind: "skip",
        outcome: "skipped_ineligible",
        message: "Asset is no longer in DELETING state",
        deleteAttempts: asset?.deleteAttempts ?? 0,
      };
    }
    const attempts = asset.deleteAttempts;
    if (
      asset.deletionClaimedAt !== null &&
      asset.deletionClaimedAt.getTime() > staleCutoff.getTime()
    ) {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: "Asset claim is no longer stale; owned by an active claim holder",
        deleteAttempts: attempts,
      };
    }
    if (asset.deletedAt !== null) {
      return {
        kind: "skip",
        outcome: "skipped_ineligible",
        message: "DELETING asset has a non-null deletedAt timestamp; claim fields left unchanged",
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly(
          "INCONSISTENT_CLAIM_STATE",
          "DELETING asset has non-null deletedAt; manual inspection required",
        ),
      };
    }
    const identity = validateIdentitySafe(asset, config);
    if (!identity.ok) {
      return {
        kind: "skip",
        outcome: "skipped_invalid_identity",
        message: identity.reason,
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly("INVALID_REGISTERED_IDENTITY", identity.reason),
      };
    }
    const references = await verifyMediaReferences(tx, {
      fileId: identity.fileId,
      url: identity.url,
    });
    if (references.totalMatchingRecords !== 0) {
      return {
        kind: "skip",
        outcome: "skipped_referenced",
        message: "Asset is referenced by CMS content; stale claim lease unchanged",
        deleteAttempts: attempts,
        rotate: true,
        anomaly: assetAnomaly(
          "REFERENCED_ASSET_PROTECTED",
          "Asset matched at least one CMS reference during stale-claim inspection and was not deleted",
          toReferenceCounts(references.counts),
        ),
      };
    }
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: {
        id: asset.id,
        status: "DELETING",
        deletionClaimId: asset.deletionClaimId,
        deletionClaimedAt: asset.deletionClaimedAt,
        updatedAt: asset.updatedAt,
        deleteAttempts: asset.deleteAttempts,
      },
      data: { deletionClaimId: claimId, deletionClaimedAt: now },
    });
    if (updated.length !== 1) {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: "Stale claim was concurrently taken over; no provider call made",
        deleteAttempts: attempts,
      };
    }
    return { kind: "reclaimed", asset: updated[0] };
  });
}

async function reserveDeleteAttempt(
  db: PrismaClient,
  params: {
    assetId: string;
    claimId: string;
    now: Date;
    config: ImageKitMediaConfig;
    releaseTarget: {
      status: "DELETE_PENDING" | "PENDING";
      expiresAt: Date | null;
    };
  },
): Promise<ReserveAttemptResult> {
  const { assetId, claimId, now, config, releaseTarget } = params;
  const releaseData = {
    status: releaseTarget.status,
    expiresAt: releaseTarget.expiresAt,
    deletionClaimId: null,
    deletionClaimedAt: null,
  };
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const asset = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!asset || asset.status !== "DELETING" || asset.deletionClaimId !== claimId) {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: "Claim is no longer owned by this worker; no provider delete call made",
        deleteAttempts: asset?.deleteAttempts ?? 0,
      };
    }
    const identity = validateIdentitySafe(asset, config);
    if (!identity.ok) {
      await tx.mediaAsset.updateManyAndReturn({
        where: { id: asset.id, status: "DELETING", deletionClaimId: claimId },
        data: releaseData,
      });
      return {
        kind: "skip",
        outcome: "skipped_invalid_identity",
        message: identity.reason,
        deleteAttempts: asset.deleteAttempts,
        anomaly: assetAnomaly("INVALID_REGISTERED_IDENTITY", identity.reason),
      };
    }
    const references = await verifyMediaReferences(tx, {
      fileId: identity.fileId,
      url: identity.url,
    });
    if (references.totalMatchingRecords !== 0) {
      await tx.mediaAsset.updateManyAndReturn({
        where: { id: asset.id, status: "DELETING", deletionClaimId: claimId },
        data: releaseData,
      });
      return {
        kind: "skip",
        outcome: "skipped_referenced",
        message: "Reference appeared before delete attempt reservation; claim released without deleting",
        deleteAttempts: asset.deleteAttempts,
        anomaly: assetAnomaly(
          "REFERENCED_ASSET_PROTECTED",
          "Asset gained a CMS reference before delete attempt reservation and was released without provider deletion",
          toReferenceCounts(references.counts),
        ),
      };
    }
    if (asset.deleteAttempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
      await tx.mediaAsset.updateManyAndReturn({
        where: { id: asset.id, status: "DELETING", deletionClaimId: claimId },
        data: releaseData,
      });
      return {
        kind: "skip",
        outcome: "retry_exhausted",
        message: `Asset reached ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts before retry reservation; no delete call made`,
        deleteAttempts: asset.deleteAttempts,
        anomaly: assetAnomaly(
          "DELETE_RETRY_EXHAUSTED",
          `Asset exhausted the maximum of ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts`,
        ),
      };
    }
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: {
        id: asset.id,
        status: "DELETING",
        deletionClaimId: claimId,
        deleteAttempts: asset.deleteAttempts,
        updatedAt: asset.updatedAt,
      },
      data: {
        deleteAttempts: { increment: 1 },
        lastDeleteAttemptAt: now,
        deletionClaimedAt: now,
      },
    });
    if (updated.length !== 1) {
      return {
        kind: "skip",
        outcome: "skipped_claimed",
        message: "Compare-and-swap attempt reservation failed; no provider delete call made",
        deleteAttempts: asset.deleteAttempts,
      };
    }
    return { kind: "reserved", asset: updated[0] };
  });
}

async function finalizeDeletedClaim(
  db: PrismaClient,
  params: { assetId: string; claimId: string; now: Date },
): Promise<FinalizeResult> {
  const { assetId, claimId, now } = params;
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const current = await tx.mediaAsset.findUnique({ where: { id: assetId } });
    if (!current || current.status !== "DELETING" || current.deletionClaimId !== claimId) {
      return { finalized: false, deleteAttempts: current?.deleteAttempts ?? 0, totalReferences: 0 };
    }
    let totalReferences = 0;
    let referenceCounts: Record<string, number> | undefined;
    if (current.fileId !== null && current.url !== null && current.fileId.length > 0 && current.url.length <= 2048) {
      const references = await verifyMediaReferences(tx, {
        fileId: current.fileId,
        url: current.url,
      });
      totalReferences = references.totalMatchingRecords;
      referenceCounts = toReferenceCounts(references.counts);
    }
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: { id: current.id, status: "DELETING", deletionClaimId: claimId },
      data: { status: "DELETED", deletedAt: now, expiresAt: null },
    });
    if (updated.length !== 1) {
      return { finalized: false, deleteAttempts: current.deleteAttempts, totalReferences, referenceCounts };
    }
    return {
      finalized: true,
      deleteAttempts: updated[0].deleteAttempts,
      totalReferences,
      referenceCounts,
    };
  });
}

async function releaseClaim(
  db: PrismaClient,
  params: {
    assetId: string;
    claimId: string;
    targetStatus: "DELETE_PENDING" | "PENDING";
    targetExpiresAt: Date | null;
    fallbackAttempts: number;
    restoreAttempts?: { deleteAttempts: number; lastDeleteAttemptAt: Date | null };
  },
): Promise<ReleaseResult> {
  const { assetId, claimId, targetStatus, targetExpiresAt, fallbackAttempts, restoreAttempts } = params;
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: { id: assetId, status: "DELETING", deletionClaimId: claimId },
      data: {
        status: targetStatus,
        expiresAt: targetExpiresAt,
        deletionClaimId: null,
        deletionClaimedAt: null,
        ...(restoreAttempts
          ? {
              deleteAttempts: restoreAttempts.deleteAttempts,
              lastDeleteAttemptAt: restoreAttempts.lastDeleteAttemptAt,
            }
          : {}),
      },
    });
    if (updated.length !== 1) {
      const current = await tx.mediaAsset.findUnique({
        where: { id: assetId },
        select: { deleteAttempts: true },
      });
      return { released: false, deleteAttempts: current?.deleteAttempts ?? fallbackAttempts };
    }
    return { released: true, deleteAttempts: updated[0].deleteAttempts };
  });
}

async function touchClaimLease(
  db: PrismaClient,
  params: { assetId: string; claimId: string; now: Date },
): Promise<{ touched: boolean; deleteAttempts: number }> {
  const { assetId, claimId, now } = params;
  return runCleanupTransaction(db, async (tx) => {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: { id: assetId, status: "DELETING", deletionClaimId: claimId },
      data: { deletionClaimedAt: now },
    });
    if (updated.length !== 1) {
      const current = await tx.mediaAsset.findUnique({
        where: { id: assetId },
        select: { deleteAttempts: true },
      });
      return { touched: false, deleteAttempts: current?.deleteAttempts ?? 0 };
    }
    return { touched: true, deleteAttempts: updated[0].deleteAttempts };
  });
}

type ItemDraft = Omit<MediaCleanupItemResult, "providerDeleteCalls" | "providerGetCalls">;

function makeDraft(
  asset: MediaAsset,
  outcome: MediaCleanupItemOutcome,
  deleteAttempts: number,
  message: string,
  extra?: { plannedAction?: "delete" | "reconcile_stale"; error?: MediaCleanupErrorInfo },
): ItemDraft {
  const draft: ItemDraft = {
    assetId: asset.id,
    fileKey: asset.fileKey,
    initialStatus: asset.status,
    outcome,
    deleteAttempts,
    message,
  };
  if (extra?.plannedAction !== undefined) draft.plannedAction = extra.plannedAction;
  if (extra?.error !== undefined) draft.error = extra.error;
  return draft;
}

type ProcessingContext = {
  db: PrismaClient;
  provider: MediaCleanupProvider;
  config: ImageKitMediaConfig;
  now: () => Date;
  providerTimeoutMs: number;
  anomalies: MediaCleanupAnomaly[];
};

function pushAssetAnomaly(
  ctx: ProcessingContext,
  asset: MediaAsset,
  anomaly: Omit<MediaCleanupAnomaly, "assetId" | "fileKey">,
): void {
  ctx.anomalies.push({
    ...anomaly,
    assetId: asset.id,
    fileKey: asset.fileKey,
  });
}

async function finalizeWithFence(
  ctx: ProcessingContext,
  asset: MediaAsset,
  claimId: string,
  label: FinalizeOutcomeLabel,
  message: string,
): Promise<ItemDraft> {
  const result = await finalizeDeletedClaim(ctx.db, {
    assetId: asset.id,
    claimId,
    now: ctx.now(),
  });
  if (!result.finalized) {
    return makeDraft(
      asset,
      "skipped_claimed",
      result.deleteAttempts,
      "Claim fence rejected finalization because the claim is no longer owned",
    );
  }
  if (result.totalReferences > 0) {
    ctx.anomalies.push({
      code: "REFERENCED_ASSET_PROTECTED",
      assetId: asset.id,
      fileKey: asset.fileKey,
      message:
        "Provider file was confirmed deleted and asset finalized as DELETED, but CMS references still exist; review CMS content",
      ...(result.referenceCounts ? { referenceCounts: result.referenceCounts } : {}),
    });
  }
  return makeDraft(asset, label, result.deleteAttempts, message);
}

async function releaseWithFence(
  ctx: ProcessingContext,
  asset: MediaAsset,
  claimId: string,
  targetStatus: "DELETE_PENDING" | "PENDING",
  targetExpiresAt: Date | null,
  draftIfReleased: (attempts: number) => ItemDraft,
  fallbackMessage: string,
  restoreAttempts?: { deleteAttempts: number; lastDeleteAttemptAt: Date | null },
): Promise<ItemDraft> {
  const released = await releaseClaim(ctx.db, {
    assetId: asset.id,
    claimId,
    targetStatus,
    targetExpiresAt,
    fallbackAttempts: asset.deleteAttempts,
    ...(restoreAttempts ? { restoreAttempts } : {}),
  });
  if (!released.released) {
    return makeDraft(asset, "skipped_claimed", released.deleteAttempts, fallbackMessage);
  }
  return draftIfReleased(released.deleteAttempts);
}

function retryExhaustedMessage(): string {
  return `Asset exhausted the maximum of ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts`;
}

async function runTrackedProviderDelete(
  ctx: ProcessingContext,
  fileId: string,
): Promise<void> {
  const timeoutMs = ctx.providerTimeoutMs;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const entry: InFlightProviderDelete = {
    settled: false,
    promise: Promise.resolve(null),
  };
  const operation = Promise.resolve().then(() =>
    ctx.provider.delete(fileId, {
      maxRetries: 0,
      timeout: timeoutMs,
      signal: controller.signal,
    }),
  );
  entry.promise = operation;
  const markSettled = () => {
    entry.settled = true;
    if (inFlightProviderDeletes.get(fileId) === entry) {
      inFlightProviderDeletes.delete(fileId);
    }
  };
  operation.then(markSettled, markSettled);
  inFlightProviderDeletes.set(fileId, entry);
  try {
    await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new ProviderCallTimeoutError("delete"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function keepUncertainClaimWithLeaseRefresh(
  ctx: ProcessingContext,
  asset: MediaAsset,
  claimId: string,
  errorInfo: MediaCleanupErrorInfo,
  message: string,
): Promise<ItemDraft> {
  const lease = await touchClaimLease(ctx.db, {
    assetId: asset.id,
    claimId,
    now: ctx.now(),
  });
  if (!lease.touched) {
    return makeDraft(
      asset,
      "skipped_claimed",
      lease.deleteAttempts,
      "Uncertain delete outcome, but claim fence detected claim ownership change; no lease refresh performed",
      { error: errorInfo },
    );
  }
  return makeDraft(asset, "uncertain_pending", lease.deleteAttempts, message, { error: errorInfo });
}

async function executeDeleteAttemptOnClaimedAsset(
  ctx: ProcessingContext,
  asset: MediaAsset,
  claimId: string,
  releaseTarget: {
    status: "DELETE_PENDING" | "PENDING";
    expiresAt: Date | null;
  },
  counters: { deleteCalls: number; getCalls: number },
  fileId: string,
  priorLastDeleteAttemptAt: Date | null,
): Promise<ItemDraft> {
  if (inFlightProviderDeletes.has(fileId)) {
    return releaseWithFence(
      ctx,
      asset,
      claimId,
      releaseTarget.status,
      releaseTarget.expiresAt,
      (attempts) =>
        makeDraft(
          asset,
          "retry_scheduled",
          attempts,
          "Skipped external provider delete because a previous delete call for this fileId has not settled; claim released with attempt counter restored and no overlapping delete dispatched",
        ),
      "Skipped overlapping external provider delete, but claim fence prevented release because claim ownership changed",
      {
        deleteAttempts: Math.max(0, asset.deleteAttempts - 1),
        lastDeleteAttemptAt: priorLastDeleteAttemptAt,
      },
    );
  }

  let deleteFailure: ClassifiedProviderFailure | null = null;
  counters.deleteCalls += 1;
  try {
    await runTrackedProviderDelete(ctx, fileId);
  } catch (error) {
    deleteFailure = classifyProviderError(error);
  }

  if (deleteFailure === null) {
    return finalizeWithFence(ctx, asset, claimId, "deleted", "Provider deletion confirmed and asset marked DELETED");
  }
  if (deleteFailure.kind === "not_found") {
    return finalizeWithFence(
      ctx,
      asset,
      claimId,
      "already_absent",
      "Provider returned 404 for delete; asset marked DELETED without retry",
    );
  }

  if (!deleteFailure.uncertain) {
    return releaseWithFence(
      ctx,
      asset,
      claimId,
      releaseTarget.status,
      releaseTarget.expiresAt,
      (attempts) => {
        const exhausted = attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS;
        if (exhausted) {
          ctx.anomalies.push({
            code: "DELETE_RETRY_EXHAUSTED",
            assetId: asset.id,
            fileKey: asset.fileKey,
            message: retryExhaustedMessage(),
          });
        }
        return makeDraft(
          asset,
          exhausted ? "retry_exhausted" : "retry_scheduled",
          attempts,
          exhausted
            ? `${retryExhaustedMessage()}; provider rejected deletion without deleting`
            : "Provider rejected deletion definitively; claim released and attempt persisted",
          { error: deleteFailure.info },
        );
      },
      "Provider rejected deletion, but claim fence prevented release because claim ownership changed",
    );
  }

  counters.getCalls += 1;
  let reconciledResponse: unknown;
  let getFailure: unknown = null;
  let getFailed = false;
  try {
    reconciledResponse = await runProviderCall(
      (opts) => ctx.provider.get(fileId, opts),
      ctx.providerTimeoutMs,
      "get",
    );
  } catch (error) {
    getFailed = true;
    getFailure = error;
  }

  if (!getFailed) {
    const identityMatches = matchesProviderFileIdentity(reconciledResponse, asset, ctx.config);
    if (identityMatches && !inFlightProviderDeletes.has(fileId)) {
      return releaseWithFence(
        ctx,
        asset,
        claimId,
        releaseTarget.status,
        releaseTarget.expiresAt,
        (attempts) => {
          const exhausted = attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS;
          if (exhausted) {
            ctx.anomalies.push({
              code: "DELETE_RETRY_EXHAUSTED",
              assetId: asset.id,
              fileKey: asset.fileKey,
              message: retryExhaustedMessage(),
            });
          }
          return makeDraft(
            asset,
            exhausted ? "retry_exhausted" : "retry_scheduled",
            attempts,
            exhausted
              ? `${retryExhaustedMessage()}; provider confirmed file is still present`
              : "Uncertain delete outcome reconciled via provider get: file is still present; attempt persisted",
            { error: deleteFailure.info },
          );
        },
        "Reconciliation found file still present, but claim fence prevented release because claim ownership changed",
      );
    }
    if (!identityMatches) {
      ctx.anomalies.push({
        code: "PROVIDER_IDENTITY_MISMATCH",
        assetId: asset.id,
        fileKey: asset.fileKey,
        message:
          "Provider get after uncertain delete returned mismatched or malformed file identity; never marked DELETED",
      });
      if (!inFlightProviderDeletes.has(fileId)) {
        return releaseWithFence(
          ctx,
          asset,
          claimId,
          releaseTarget.status,
          releaseTarget.expiresAt,
          (attempts) => {
            const exhausted = attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS;
            if (exhausted) {
              ctx.anomalies.push({
                code: "DELETE_RETRY_EXHAUSTED",
                assetId: asset.id,
                fileKey: asset.fileKey,
                message: retryExhaustedMessage(),
              });
            }
            return makeDraft(
              asset,
              exhausted ? "retry_exhausted" : "retry_scheduled",
              attempts,
              "Uncertain delete outcome reconciled with provider identity mismatch; released without marking DELETED",
              { error: deleteFailure.info },
            );
          },
          "Provider identity mismatched, and claim fence prevented release because claim ownership changed",
        );
      }
    }
    return keepUncertainClaimWithLeaseRefresh(
      ctx,
      asset,
      claimId,
      deleteFailure.info,
      "External provider delete call has not settled after timeout and file absence was not confirmed; kept DELETING claim and refreshed lease to prevent overlapping external deletes",
    );
  }

  const classifiedGet = classifyProviderError(getFailure);
  if (classifiedGet.kind === "not_found") {
    return finalizeWithFence(
      ctx,
      asset,
      claimId,
      "reconciled_deleted",
      "Uncertain delete outcome reconciled via provider get returning 404; asset marked DELETED",
    );
  }

  return keepUncertainClaimWithLeaseRefresh(
    ctx,
    asset,
    claimId,
    deleteFailure.info,
    "Delete outcome remains uncertain and reconciliation get could not confirm existence; asset left DELETING with refreshed active claim lease for stale recovery",
  );
}

async function processFreshCandidate(ctx: ProcessingContext, candidate: MediaAsset, counters: { deleteCalls: number; getCalls: number }): Promise<ItemDraft> {
  const claimId = randomUUID();
  const now = ctx.now();
  const claimed = await claimFreshAsset(ctx.db, {
    assetId: candidate.id,
    claimId,
    now,
    config: ctx.config,
  });
  if (claimed.kind === "skip") {
    if (claimed.rotate) await rotateSkippedCandidate(ctx.db, candidate);
    if (claimed.anomaly) pushAssetAnomaly(ctx, candidate, claimed.anomaly);
    return makeDraft(candidate, claimed.outcome, claimed.deleteAttempts, claimed.message);
  }
  const asset = claimed.asset;
  const identity = validateIdentitySafe(asset, ctx.config);
  const releaseTarget = { status: claimed.priorStatus, expiresAt: claimed.priorExpiresAt };
  if (!identity.ok) {
    return releaseWithFence(
      ctx,
      asset,
      claimId,
      releaseTarget.status,
      releaseTarget.expiresAt,
      (attempts) => {
        ctx.anomalies.push({
          code: "INVALID_REGISTERED_IDENTITY",
          assetId: asset.id,
          fileKey: asset.fileKey,
          message: identity.reason,
        });
        return makeDraft(asset, "skipped_invalid_identity", attempts, identity.reason);
      },
      "Claimed asset identity check failed and claim fence prevented release",
    );
  }

  counters.getCalls += 1;
  let preGetResponse: unknown;
  let preGetError: unknown = null;
  let preGetFailed = false;
  try {
    preGetResponse = await runProviderCall(
      (opts) => ctx.provider.get(identity.fileId, opts),
      ctx.providerTimeoutMs,
      "pre-delete get",
    );
  } catch (error) {
    preGetFailed = true;
    preGetError = error;
  }

  if (preGetFailed) {
    const classifiedGet = classifyProviderError(preGetError);
    if (classifiedGet.kind === "not_found") {
      return finalizeWithFence(
        ctx,
        asset,
        claimId,
        "already_absent",
        "Fresh pre-delete provider get returned 404; asset marked DELETED without calling provider delete",
      );
    }
    return releaseWithFence(
      ctx,
      asset,
      claimId,
      releaseTarget.status,
      releaseTarget.expiresAt,
      (attempts) =>
        makeDraft(
          asset,
          "retry_scheduled",
          attempts,
          "Fresh pre-delete provider get failed without confirming file identity; released without calling delete or burning a delete attempt",
          { error: classifiedGet.info },
        ),
      "Fresh pre-delete provider get failed, and claim fence prevented release because claim ownership changed",
    );
  }

  if (!matchesProviderFileIdentity(preGetResponse, asset, ctx.config)) {
    ctx.anomalies.push({
      code: "PROVIDER_IDENTITY_MISMATCH",
      assetId: asset.id,
      fileKey: asset.fileKey,
      message:
        "Fresh pre-delete provider get returned mismatched or malformed file identity; provider delete was never called",
    });
    return releaseWithFence(
      ctx,
      asset,
      claimId,
      releaseTarget.status,
      releaseTarget.expiresAt,
      (attempts) =>
        makeDraft(
          asset,
          "skipped_invalid_identity",
          attempts,
          "Fresh pre-delete provider identity mismatch; released without calling provider delete or burning a delete attempt",
        ),
      "Pre-delete provider identity mismatched, and claim fence prevented release because claim ownership changed",
    );
  }

  const reserved = await reserveDeleteAttempt(ctx.db, {
    assetId: asset.id,
    claimId,
    now: ctx.now(),
    config: ctx.config,
    releaseTarget,
  });
  if (reserved.kind === "skip") {
    if (reserved.anomaly) pushAssetAnomaly(ctx, asset, reserved.anomaly);
    return makeDraft(asset, reserved.outcome, reserved.deleteAttempts, reserved.message);
  }
  return executeDeleteAttemptOnClaimedAsset(
    ctx,
    reserved.asset,
    claimId,
    releaseTarget,
    counters,
    identity.fileId,
    asset.lastDeleteAttemptAt,
  );
}

async function processStaleCandidate(
  ctx: ProcessingContext,
  candidate: MediaAsset,
  staleCutoff: Date,
  counters: { deleteCalls: number; getCalls: number },
): Promise<ItemDraft> {
  const claimId = randomUUID();
  const reclaimed = await reclaimStaleAsset(ctx.db, {
    assetId: candidate.id,
    claimId,
    now: ctx.now(),
    staleCutoff,
    config: ctx.config,
  });
  if (reclaimed.kind === "skip") {
    if (reclaimed.rotate) await rotateSkippedCandidate(ctx.db, candidate);
    if (reclaimed.anomaly) pushAssetAnomaly(ctx, candidate, reclaimed.anomaly);
    return makeDraft(candidate, reclaimed.outcome, reclaimed.deleteAttempts, reclaimed.message);
  }
  const asset = reclaimed.asset;
  const fileId = asset.fileId as string;

  counters.getCalls += 1;
  let getResponse: unknown;
  let getError: unknown = null;
  let getFailed = false;
  try {
    getResponse = await runProviderCall(
      (opts) => ctx.provider.get(fileId, opts),
      ctx.providerTimeoutMs,
      "stale get",
    );
  } catch (error) {
    getFailed = true;
    getError = error;
  }

  if (!getFailed) {
    if (!matchesProviderFileIdentity(getResponse, asset, ctx.config)) {
      ctx.anomalies.push({
        code: "PROVIDER_IDENTITY_MISMATCH",
        assetId: asset.id,
        fileKey: asset.fileKey,
        message:
          "Provider get during stale-claim recovery returned mismatched or malformed file identity; released without deleting",
      });
      return releaseWithFence(
        ctx,
        asset,
        claimId,
        "DELETE_PENDING",
        null,
        (attempts) =>
          makeDraft(
            asset,
            "skipped_invalid_identity",
            attempts,
            "Stale recovery aborted: provider file identity did not match registered identity",
          ),
        "Provider identity mismatched, and claim fence prevented release because claim ownership changed",
      );
    }

    if (asset.deleteAttempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
      return releaseWithFence(
        ctx,
        asset,
        claimId,
        "DELETE_PENDING",
        null,
        (attempts) => {
          ctx.anomalies.push({
            code: "DELETE_RETRY_EXHAUSTED",
            assetId: asset.id,
            fileKey: asset.fileKey,
            message: retryExhaustedMessage(),
          });
          return makeDraft(
            asset,
            "retry_exhausted",
            attempts,
            `${retryExhaustedMessage()}; provider file still present and no further delete was attempted`,
          );
        },
        "Retry limit reached, and claim fence prevented release because claim ownership changed",
      );
    }

    const reserved = await reserveDeleteAttempt(ctx.db, {
      assetId: asset.id,
      claimId,
      now: ctx.now(),
      config: ctx.config,
      releaseTarget: { status: "DELETE_PENDING", expiresAt: null },
    });
    if (reserved.kind === "skip") {
      if (reserved.anomaly) pushAssetAnomaly(ctx, asset, reserved.anomaly);
      return makeDraft(asset, reserved.outcome, reserved.deleteAttempts, reserved.message);
    }
    return executeDeleteAttemptOnClaimedAsset(
      ctx,
      reserved.asset,
      claimId,
      { status: "DELETE_PENDING", expiresAt: null },
      counters,
      fileId,
      asset.lastDeleteAttemptAt,
    );
  }

  const classifiedGet = classifyProviderError(getError);
  if (classifiedGet.kind === "not_found") {
    return finalizeWithFence(
      ctx,
      asset,
      claimId,
      "reconciled_deleted",
      "Stale claim recovery confirmed via provider get 404 that the file is already gone; finalized DELETED",
    );
  }

  return releaseWithFence(
    ctx,
    asset,
    claimId,
    "DELETE_PENDING",
    null,
    (attempts) => {
      if (attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
        ctx.anomalies.push({
          code: "DELETE_RETRY_EXHAUSTED",
          assetId: asset.id,
          fileKey: asset.fileKey,
          message: retryExhaustedMessage(),
        });
      }
      return makeDraft(
        asset,
        "stale_reconcile_deferred",
        attempts,
        "Stale claim reconciliation get failed without confirming absence; released to DELETE_PENDING without delete attempt",
        { error: classifiedGet.info },
      );
    },
    "Stale reconciliation get failed, and claim fence prevented release because claim ownership changed",
  );
}

async function evaluateDryRunCandidate(
  ctx: ProcessingContext,
  candidate: MediaAsset,
): Promise<ItemDraft> {
  const { asset, attempts } = { asset: candidate, attempts: candidate.deleteAttempts };
  const identity = validateIdentitySafe(asset, ctx.config);
  if (!identity.ok) {
    pushAssetAnomaly(ctx, asset, {
      code: "INVALID_REGISTERED_IDENTITY",
      message: identity.reason,
    });
    return makeDraft(asset, "skipped_invalid_identity", attempts, identity.reason);
  }
  if (asset.status === "DELETING") {
    if (asset.deletedAt !== null) {
      const message = "DELETING asset has a non-null deletedAt timestamp; manual inspection required";
      pushAssetAnomaly(ctx, asset, { code: "INCONSISTENT_CLAIM_STATE", message });
      return makeDraft(asset, "skipped_ineligible", attempts, message);
    }
  } else if (
    asset.deletionClaimId !== null ||
    asset.deletionClaimedAt !== null ||
    asset.deletedAt !== null
  ) {
    const message = "Asset carries inconsistent claim or deletion timestamp state; left unchanged";
    pushAssetAnomaly(ctx, asset, {
      code: "INCONSISTENT_CLAIM_STATE",
      message,
    });
    return makeDraft(asset, "skipped_ineligible", attempts, message);
  }

  const references = await verifyMediaReferences(ctx.db, {
    fileId: identity.fileId,
    url: identity.url,
  });
  if (references.totalMatchingRecords !== 0) {
    const message = "Asset is still referenced by CMS content; deletion aborted";
    pushAssetAnomaly(ctx, asset, {
      code: "REFERENCED_ASSET_PROTECTED",
      message,
      referenceCounts: toReferenceCounts(references.counts),
    });
    return makeDraft(asset, "skipped_referenced", attempts, message);
  }

  if (asset.status !== "DELETING" && attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
    pushAssetAnomaly(ctx, asset, {
      code: "DELETE_RETRY_EXHAUSTED",
      message: retryExhaustedMessage(),
    });
    return makeDraft(
      asset,
      "retry_exhausted",
      attempts,
      `Asset already reached ${MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS} delete attempts; no provider call made`,
      { plannedAction: "delete" },
    );
  }

  if (asset.status === "DELETING" && attempts >= MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS) {
    pushAssetAnomaly(ctx, asset, {
      code: "DELETE_RETRY_EXHAUSTED",
      message: retryExhaustedMessage(),
    });
    return makeDraft(
      asset,
      "retry_exhausted",
      attempts,
      "Stale claim eligible for read-only reconciliation, but delete attempts are exhausted; no provider call made in dry-run",
      { plannedAction: "reconcile_stale" },
    );
  }

  return makeDraft(
    asset,
    "planned",
    attempts,
    asset.status === "DELETING"
      ? "Dry-run: stale DELETING claim would be reclaimed and reconciled via provider metadata before any delete"
      : "Dry-run: asset is eligible for claim and provider deletion",
    { plannedAction: asset.status === "DELETING" ? "reconcile_stale" : "delete" },
  );
}

async function scanUnexpectedAttached(db: PrismaClient, batchSize: number): Promise<MediaCleanupAnomaly[]> {
  const rows = await db.mediaAsset.findMany({
    where: {
      status: "ATTACHED",
      OR: [
        { deleteAttempts: { gt: 0 } },
        { lastDeleteAttemptAt: { not: null } },
        { deletionClaimId: { not: null } },
        { deletionClaimedAt: { not: null } },
        { expiresAt: { not: null } },
        { deletedAt: { not: null } },
      ],
    },
    orderBy: [{ updatedAt: "asc" }, { id: "asc" }],
    take: batchSize,
  });
  return rows.map((row) => ({
    code: "UNEXPECTED_ATTACHED_STATE",
    assetId: row.id,
    fileKey: row.fileKey,
    message:
      "ATTACHED asset carries deletion attempts, timestamps, claim fields, or expiry state and was excluded from cleanup",
  }));
}

async function scanUnregisteredCmsReferences(db: PrismaClient): Promise<MediaCleanupAnomaly[]> {
  type Entry = { source: string; sourceId: string; publicId: string | null; url: string | null };

  const [siteContent, banners, services, projects, projectImages, blogs, settings] =
    await Promise.all([
      db.siteContent.findMany({
        select: { id: true, imagePublicId: true, imageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.banner.findMany({
        select: { id: true, imagePublicId: true, imageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.service.findMany({
        select: { id: true, imagePublicId: true, imageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.project.findMany({
        select: { id: true, coverImagePublicId: true, coverImageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.projectImage.findMany({
        select: { id: true, imagePublicId: true, imageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.blog.findMany({
        select: { id: true, imagePublicId: true, imageUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
      db.siteSettings.findMany({
        select: { id: true, logoPublicId: true, logoUrl: true },
        orderBy: { id: "asc" },
        take: CMS_REFERENCE_SCAN_PER_MODEL,
      }),
    ]);

  const entries: Entry[] = [
    ...siteContent.map((r) => ({ source: "SiteContent", sourceId: r.id, publicId: r.imagePublicId, url: r.imageUrl })),
    ...banners.map((r) => ({ source: "Banner", sourceId: r.id, publicId: r.imagePublicId, url: r.imageUrl })),
    ...services.map((r) => ({ source: "Service", sourceId: r.id, publicId: r.imagePublicId, url: r.imageUrl })),
    ...projects.map((r) => ({ source: "Project", sourceId: r.id, publicId: r.coverImagePublicId, url: r.coverImageUrl })),
    ...projectImages.map((r) => ({ source: "ProjectImage", sourceId: r.id, publicId: r.imagePublicId, url: r.imageUrl })),
    ...blogs.map((r) => ({ source: "Blog", sourceId: r.id, publicId: r.imagePublicId, url: r.imageUrl })),
    ...settings.map((r) => ({ source: "SiteSettings", sourceId: String(r.id), publicId: r.logoPublicId, url: r.logoUrl })),
  ];

  const active = entries.filter(
    (entry) =>
      (typeof entry.publicId === "string" && entry.publicId.length > 0) ||
      (typeof entry.url === "string" && entry.url.length > 0),
  );
  if (active.length === 0) return [];

  const publicIds = Array.from(
    new Set(
      active
        .map((entry) => entry.publicId)
        .filter((value): value is string => typeof value === "string" && value.length > 0),
    ),
  );
  const urls = Array.from(
    new Set(
      active
        .map((entry) => entry.url)
        .filter((value): value is string => typeof value === "string" && value.length > 0),
    ),
  );

  const or: Prisma.MediaAssetWhereInput[] = [];
  if (publicIds.length > 0) or.push({ fileId: { in: publicIds } });
  if (urls.length > 0) or.push({ url: { in: urls } });
  const matched = or.length > 0
    ? await db.mediaAsset.findMany({ where: { OR: or }, select: { fileId: true, url: true } })
    : [];

  const knownIds = new Set(matched.map((row) => row.fileId).filter((v): v is string => v !== null));
  const knownUrls = new Set(matched.map((row) => row.url).filter((v): v is string => v !== null));

  const anomalies: MediaCleanupAnomaly[] = [];
  for (const entry of active) {
    if (anomalies.length >= MAX_LEGACY_REFERENCE_ANOMALIES) break;
    const isRegistered =
      (entry.publicId !== null && entry.publicId !== "" && knownIds.has(entry.publicId)) ||
      (entry.url !== null && entry.url !== "" && knownUrls.has(entry.url));
    if (!isRegistered) {
      anomalies.push({
        code: "UNREGISTERED_CMS_REFERENCE",
        source: entry.source,
        sourceId: entry.sourceId,
        message:
          "CMS record references an unregistered or legacy image that has no matching MediaAsset; never eligible for provider deletion",
      });
    }
  }
  return anomalies;
}

export async function runMediaLifecycleCleanup(
  options?: MediaCleanupOptions,
  deps: MediaCleanupDeps = {},
): Promise<MediaCleanupReport> {
  const normalized = normalizeOptions(options);
  const config = typeof deps.config === "function" ? deps.config() : (deps.config ?? getImageKitMediaConfig());
  parseConfiguredEndpoint(config);

  const db = deps.db ?? defaultPrisma;
  const provider = deps.provider ?? defaultProvider;
  const nowFn = deps.now ?? (() => new Date());

  const scanned = {
    deletePending: 0,
    expiredPending: 0,
    staleDeleting: 0,
    activeDeletingSkipped: 0,
  };
  const anomalies: MediaCleanupAnomaly[] = [];
  const items: MediaCleanupItemResult[] = [];

  const initialNow = nowFn();
  const staleCutoff = new Date(initialNow.getTime() - normalized.staleClaimMs);

  const candidateOrder = [{ updatedAt: "asc" as const }, { id: "asc" as const }];
  const [deletePendingRows, expiredPendingRows, staleDeletingRows, activeDeletingCount] =
    await Promise.all([
      db.mediaAsset.findMany({
        where: { status: "DELETE_PENDING" },
        orderBy: candidateOrder,
        take: normalized.batchSize,
      }),
      db.mediaAsset.findMany({
        where: {
          status: "PENDING",
          expiresAt: { not: null, lte: initialNow },
        },
        orderBy: candidateOrder,
        take: normalized.batchSize,
      }),
      db.mediaAsset.findMany({
        where: {
          status: "DELETING",
          OR: [{ deletionClaimedAt: null }, { deletionClaimedAt: { lte: staleCutoff } }],
        },
        orderBy: candidateOrder,
        take: normalized.batchSize,
      }),
      db.mediaAsset.count({
        where: {
          status: "DELETING",
          deletionClaimId: { not: null },
          deletionClaimedAt: { gt: staleCutoff },
        },
      }),
    ]);

  scanned.deletePending = deletePendingRows.length;
  scanned.expiredPending = expiredPendingRows.length;
  scanned.staleDeleting = staleDeletingRows.length;
  scanned.activeDeletingSkipped = activeDeletingCount;

  const merged = [...deletePendingRows, ...expiredPendingRows, ...staleDeletingRows].sort((a, b) => {
    const timeDiff = a.updatedAt.getTime() - b.updatedAt.getTime();
    return timeDiff !== 0 ? timeDiff : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const selected = merged.slice(0, normalized.batchSize);

  const ctx: ProcessingContext = {
    db,
    provider,
    config,
    now: nowFn,
    providerTimeoutMs: normalized.providerTimeoutMs,
    anomalies,
  };

  for (const candidate of selected) {
    const counters = { deleteCalls: 0, getCalls: 0 };
    try {
      const draft = normalized.dryRun
        ? await evaluateDryRunCandidate(ctx, candidate)
        : candidate.status === "DELETING"
          ? await processStaleCandidate(
              ctx,
              candidate,
              new Date(nowFn().getTime() - normalized.staleClaimMs),
              counters,
            )
          : await processFreshCandidate(ctx, candidate, counters);
      items.push({
        ...draft,
        initialStatus: candidate.status,
        providerDeleteCalls: counters.deleteCalls,
        providerGetCalls: counters.getCalls,
      });
    } catch (error) {
      items.push({
        assetId: candidate.id,
        fileKey: candidate.fileKey,
        initialStatus: candidate.status,
        outcome: "failed_error",
        deleteAttempts: candidate.deleteAttempts,
        providerDeleteCalls: counters.deleteCalls,
        providerGetCalls: counters.getCalls,
        error: sanitizeErrorInfo(error),
        message: "Unexpected or persistence error while processing asset; any committed claim lease will expire for stale reconciliation",
      });
    }
  }

  anomalies.push(...(await scanUnexpectedAttached(db, normalized.batchSize)));
  anomalies.push(...(await scanUnregisteredCmsReferences(db)));

  const counts: Record<MediaCleanupItemOutcome, number> = {
    planned: 0,
    deleted: 0,
    already_absent: 0,
    reconciled_deleted: 0,
    retry_scheduled: 0,
    retry_exhausted: 0,
    uncertain_pending: 0,
    skipped_claimed: 0,
    skipped_ineligible: 0,
    skipped_referenced: 0,
    skipped_invalid_identity: 0,
    stale_reconcile_deferred: 0,
    failed_error: 0,
  };
  let providerDeleteCalls = 0;
  let providerGetCalls = 0;
  for (const item of items) {
    counts[item.outcome] += 1;
    providerDeleteCalls += item.providerDeleteCalls;
    providerGetCalls += item.providerGetCalls;
  }

  return {
    dryRun: normalized.dryRun,
    batchSize: normalized.batchSize,
    maxDeleteAttempts: MEDIA_CLEANUP_MAX_DELETE_ATTEMPTS,
    staleClaimMs: normalized.staleClaimMs,
    providerTimeoutMs: normalized.providerTimeoutMs,
    scanned,
    selected: selected.length,
    counts,
    providerDeleteCalls,
    providerGetCalls,
    items,
    anomalies,
  };
}
