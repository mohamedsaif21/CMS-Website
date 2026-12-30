import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { Prisma } from "../src/generated/prisma/client";

export type AssetStatus =
  | "UPLOADING"
  | "PENDING"
  | "ATTACHED"
  | "DELETE_PENDING"
  | "DELETING"
  | "DELETED";

export type AssetDestination =
  | "branding"
  | "hero"
  | "about"
  | "partners"
  | "services"
  | "projects"
  | "banners"
  | "blogs";

export type AssetFixture = {
  fileKey: string;
  fileName: string;
  filePath: string;
  destination: AssetDestination;
  mimeType: string;
  sizeBytes: number;
  width: number;
  height: number;
  status: AssetStatus;
  fileId: string | null;
  url: string | null;
  uploadedById: string | null;
  expiresAt: Date | null;
  deleteAttempts: number;
  lastDeleteAttemptAt: Date | null;
  deletionClaimId: string | null;
  deletionClaimedAt: Date | null;
  deletedAt: Date | null;
};

export type Fingerprint = Record<string, { count: number; digest: string }>;

export const FINGERPRINT_TABLES = [
  "users",
  "media_assets",
  "services",
  "site_content",
  "banners",
  "projects",
  "project_images",
  "blogs",
  "site_settings",
  "login_rate_limits",
  "reviews",
  "enquiries",
] as const;

export type FingerprintTable = (typeof FINGERPRINT_TABLES)[number];

const FINGERPRINT_TABLE_SET: ReadonlySet<string> = new Set(FINGERPRINT_TABLES);

export type FingerprintQueryClient = {
  $queryRaw<T = unknown>(
    query: Prisma.Sql,
    ...values: unknown[]
  ): Promise<T>;
};

export async function captureTableFingerprints(
  client: FingerprintQueryClient,
  tables: readonly FingerprintTable[] = FINGERPRINT_TABLES,
  excludeIdsByTable: Partial<Record<FingerprintTable, readonly string[]>> = {},
): Promise<Fingerprint> {
  for (const table of tables) {
    if (!FINGERPRINT_TABLE_SET.has(table)) {
      throw new Error(`Unsupported fingerprint table: ${table}`);
    }
  }

  const fingerprint: Fingerprint = {};
  for (const table of tables) {
    const excluded = excludeIdsByTable[table];
    const rows = excluded && excluded.length > 0
      ? await client.$queryRaw<{ count: number; digest: string }[]>(
          Prisma.sql`SELECT COUNT(*)::int AS count, MD5(COALESCE(STRING_AGG(TO_JSONB(t)::text, '|' ORDER BY t.id), '')) AS digest FROM ${Prisma.raw(`"${table}"`)} t WHERE t.id NOT IN (${Prisma.join(excluded)})`,
        )
      : await client.$queryRaw<{ count: number; digest: string }[]>(
          Prisma.sql`SELECT COUNT(*)::int AS count, MD5(COALESCE(STRING_AGG(TO_JSONB(t)::text, '|' ORDER BY t.id), '')) AS digest FROM ${Prisma.raw(`"${table}"`)} t`,
        );
    fingerprint[table] = rows[0];
  }
  return fingerprint;
}

export function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
    .replace(/DATABASE_URL=\S+/gi, "DATABASE_URL=[redacted]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .slice(0, 300);
}

export function isSerializableConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === "P2034" || code === "40001" || code === "40P01";
}

export function createBarrier() {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  label: string,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timeout after ${ms}ms: ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function createDbTestHarness() {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("Database-backed media tests require NODE_ENV=test");
  }

  const sourceUrlString = process.env.DATABASE_URL;
  if (!sourceUrlString) {
    throw new Error("DATABASE_URL is not configured");
  }

  let sourceUrl: URL;
  try {
    sourceUrl = new URL(sourceUrlString);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }
  if (sourceUrl.hostname !== "localhost") {
    throw new Error("Database-backed media tests require localhost");
  }

  const isolatedUrl = new URL(sourceUrlString);
  isolatedUrl.pathname = "/kavis_media_test";
  isolatedUrl.searchParams.delete("schema");
  process.env.DATABASE_URL = isolatedUrl.toString();

  const { prisma } = await import("../src/lib/db");
  const {
    MediaAttachmentError,
    attachRegisteredMedia,
  } = await import("../src/lib/media/media-attachment-guard");
  const { acquireMediaAssetAdvisoryLock } = await import("../src/lib/media/media-asset-lock");
  const { getUploadDestinationFolder } = await import("../src/lib/media/constants");
  const { verifyMediaReferences } = await import("../src/lib/media/media-reference-verification");

  type Tx = Parameters<typeof attachRegisteredMedia>[0];
  type AssetRecord = NonNullable<Awaited<ReturnType<typeof prisma.mediaAsset.findUnique>>>;

  const SYNTHETIC_CONFIG = {
    urlEndpoint: "https://ik.imagekit.io/saifdev",
    rootFolder: "/clients/kavis-construction",
    publicKey: "test-public-key",
  };

  const tracked = {
    userIds: new Set<string>(),
    serviceIds: new Set<string>(),
    siteContentIds: new Set<string>(),
    bannerIds: new Set<string>(),
    projectIds: new Set<string>(),
    projectImageIds: new Set<string>(),
    blogIds: new Set<string>(),
    siteSettingsIds: new Set<number>(),
    mediaAssetIds: new Set<string>(),
    loginRateLimitsIds: new Set<string>(),
    reviewsIds: new Set<string>(),
    enquiriesIds: new Set<string>(),
  };

  const cleanupErrors: string[] = [];

  async function captureFingerprint(): Promise<Fingerprint> {
    return prisma.$transaction((tx) => captureTableFingerprints(tx), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async function verifyTarget(): Promise<void> {
    const [identity] = await prisma.$queryRaw<
      {
        currentDatabase: string;
        currentUser: string;
        sessionUser: string;
        inRecovery: boolean;
      }[]
    >`SELECT current_database() AS "currentDatabase", current_user AS "currentUser", session_user AS "sessionUser", pg_is_in_recovery() AS "inRecovery"`;
    const expectedUser = decodeURIComponent(isolatedUrl.username);
    assert.equal(identity.currentDatabase, "kavis_media_test");
    assert.equal(identity.currentUser, expectedUser);
    assert.equal(identity.sessionUser, expectedUser);
    assert.equal(identity.inRecovery, false);

    const migrations = await prisma.$queryRaw<
      { migration_name: string; finished: boolean }[]
    >`SELECT migration_name, finished_at IS NOT NULL AS finished FROM _prisma_migrations ORDER BY migration_name`;
    assert.equal(migrations.length, 4);
    assert.ok(migrations.every((migration) => migration.finished));

    console.log(
      "Verified isolated target:",
      `${isolatedUrl.hostname}/${isolatedUrl.pathname.replace(/^\//, "")}`,
    );
  }

  function makeAssetFixture(overrides: Partial<AssetFixture> = {}): AssetFixture {
    const fileKey = overrides.fileKey ?? randomUUID();
    const destination: AssetDestination = overrides.destination ?? "services";
    const mimeType = overrides.mimeType ?? "image/png";
    const extension = mimeType === "image/jpeg" ? "jpg" : mimeType === "image/webp" ? "webp" : "png";
    const fileName = overrides.fileName ?? `${fileKey}.${extension}`;
    const filePath = overrides.filePath ?? `${getUploadDestinationFolder(destination)}/${fileName}`;
    const fileId = overrides.fileId === undefined ? `ik_g_db_${randomUUID()}` : overrides.fileId;
    return {
      fileKey,
      fileName,
      filePath,
      destination,
      mimeType,
      sizeBytes: 1234,
      width: 50,
      height: 25,
      status: "PENDING",
      fileId,
      url: `https://ik.imagekit.io/saifdev${filePath}?updatedAt=1700000000000`,
      expiresAt: new Date(Date.now() + 3_600_000),
      deleteAttempts: 0,
      lastDeleteAttemptAt: null,
      deletionClaimId: null,
      deletionClaimedAt: null,
      deletedAt: null,
      ...overrides,
      uploadedById: overrides.uploadedById ?? null,
    };
  }

  async function createUser() {
    const user = await prisma.user.create({
      data: {
        name: "Attachment Guard Test",
        email: `attachment-guard-${randomUUID()}@example.invalid`,
        passwordHash: "sanitized-test-hash",
        isActive: true,
      },
    });
    tracked.userIds.add(user.id);
    return user;
  }

  async function createService() {
    const service = await prisma.service.create({
      data: {
        title: "Attachment Guard Test",
        slug: `attachment-guard-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });
    tracked.serviceIds.add(service.id);
    return service;
  }

  async function createAsset(overrides: Partial<AssetFixture> = {}) {
    const fixture = makeAssetFixture(overrides);
    const created = await prisma.mediaAsset.create({ data: fixture });
    tracked.mediaAssetIds.add(created.id);
    return created;
  }

  function requireFileId(asset: AssetRecord): string {
    assert.equal(typeof asset.fileId, "string");
    return asset.fileId as string;
  }

  function inputFor(
    asset: AssetRecord,
    actorUserId: string,
    destination: AssetDestination = "services",
  ) {
    return {
      fileId: requireFileId(asset),
      actorUserId,
      destination,
      config: SYNTHETIC_CONFIG,
    };
  }

  async function runSerializable<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return prisma.$transaction(fn, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  async function expectAttachmentError(
    run: () => Promise<unknown>,
    code: "SERVICE_MEDIA_NOT_FOUND" | "SERVICE_MEDIA_CONFLICT",
    status: number,
    message?: string,
  ): Promise<InstanceType<typeof MediaAttachmentError>> {
    try {
      await run();
    } catch (error) {
      assert.ok(
        error instanceof MediaAttachmentError,
        `expected MediaAttachmentError, got ${sanitizeError(error)}`,
      );
      assert.equal(error.code, code);
      assert.equal(error.status, status);
      if (message !== undefined) assert.equal(error.message, message);
      return error;
    }
    assert.fail(`expected MediaAttachmentError(${code})`);
  }

  async function expectPreservedFailure(
    label: string,
    asset: AssetRecord,
    input: {
      fileId: string;
      actorUserId: string;
      destination: AssetDestination;
    },
    code: "SERVICE_MEDIA_NOT_FOUND" | "SERVICE_MEDIA_CONFLICT",
    status: number,
    message?: string,
  ): Promise<InstanceType<typeof MediaAttachmentError>> {
    const before = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    const error = await expectAttachmentError(
      () => runSerializable((tx) => attachRegisteredMedia(tx, { ...input, config: SYNTHETIC_CONFIG })),
      code,
      status,
      message,
    );
    const after = await prisma.mediaAsset.findUnique({ where: { id: asset.id } });
    assert.deepEqual(after, before, `${label}: asset metadata changed`);
    return error;
  }

  async function cleanup(): Promise<void> {
    try {
      for (const id of tracked.projectImageIds) {
        await prisma.projectImage.deleteMany({ where: { id } });
      }
      for (const id of tracked.projectIds) {
        await prisma.project.deleteMany({ where: { id } });
      }
      for (const id of tracked.siteContentIds) {
        await prisma.siteContent.deleteMany({ where: { id } });
      }
      for (const id of tracked.bannerIds) {
        await prisma.banner.deleteMany({ where: { id } });
      }
      for (const id of tracked.blogIds) {
        await prisma.blog.deleteMany({ where: { id } });
      }
      for (const id of tracked.enquiriesIds) {
        await prisma.enquiry.deleteMany({ where: { id } });
      }
      for (const id of tracked.serviceIds) {
        await prisma.service.deleteMany({ where: { id } });
      }
      for (const id of tracked.siteSettingsIds) {
        await prisma.siteSettings.deleteMany({ where: { id } });
      }
      for (const id of tracked.mediaAssetIds) {
        await prisma.mediaAsset.deleteMany({ where: { id } });
      }
      for (const id of tracked.loginRateLimitsIds) {
        await prisma.loginRateLimit.deleteMany({ where: { id } });
      }
      for (const id of tracked.reviewsIds) {
        await prisma.review.deleteMany({ where: { id } });
      }
      for (const id of tracked.userIds) {
        await prisma.user.deleteMany({ where: { id } });
      }
    } catch (error) {
      cleanupErrors.push(sanitizeError(error));
      throw new Error(`Cleanup failed: ${cleanupErrors.join("; ")}`);
    }
  }

  return {
    prisma,
    Prisma,
    MediaAttachmentError,
    attachRegisteredMedia,
    acquireMediaAssetAdvisoryLock,
    verifyMediaReferences,
    getUploadDestinationFolder,
    SYNTHETIC_CONFIG,
    tracked,
    cleanupErrors,
    captureFingerprint,
    verifyTarget,
    makeAssetFixture,
    createUser,
    createService,
    createAsset,
    requireFileId,
    inputFor,
    runSerializable,
    expectAttachmentError,
    expectPreservedFailure,
    cleanup,
    types: {} as { Tx: Tx; AssetRecord: AssetRecord },
  };
}

export type DbTestHarness = Awaited<ReturnType<typeof createDbTestHarness>>;
