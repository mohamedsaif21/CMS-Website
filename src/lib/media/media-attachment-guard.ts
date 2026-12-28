import "server-only";

import type { Prisma } from "../../generated/prisma/client";
import { getImageKitMediaConfig, type ImageKitMediaConfig } from "./config";
import {
  isUploadDestination,
  type AllowedImageMimeType,
  type UploadDestination,
} from "./constants";
import { acquireMediaAssetAdvisoryLock } from "./media-asset-lock";
import {
  verifyMediaReferences,
  type MediaReferenceVerificationResult,
} from "./media-reference-verification";
import { validateRegisteredAssetIdentity } from "./registered-identity";
import { RegisteredUploadVerificationError } from "./upload-errors";

export type MediaAttachmentErrorCode =
  | "MEDIA_ATTACHMENT_INVALID_INPUT"
  | "SERVICE_MEDIA_NOT_FOUND"
  | "SERVICE_MEDIA_CONFLICT";

export class MediaAttachmentError extends Error {
  readonly code: MediaAttachmentErrorCode;
  readonly status: number;
  readonly referenceResult?: MediaReferenceVerificationResult;

  constructor(options: {
    code: MediaAttachmentErrorCode;
    status: number;
    message: string;
    cause?: unknown;
    referenceResult?: MediaReferenceVerificationResult;
  }) {
    super(options.message, { cause: options.cause });
    this.name = "MediaAttachmentError";
    this.code = options.code;
    this.status = options.status;
    this.referenceResult = options.referenceResult;
  }
}

export type AttachRegisteredMediaInput = Readonly<{
  fileId: string;
  actorUserId: string;
  destination: UploadDestination;
  config?: ImageKitMediaConfig;
}>;

export type AttachedRegisteredMedia = Readonly<{
  id: string;
  fileKey: string;
  fileId: string;
  fileName: string;
  filePath: string;
  destination: UploadDestination;
  url: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  status: "ATTACHED";
  uploadedById: string | null;
  expiresAt: null;
}>;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalidInput(message: string): MediaAttachmentError {
  return new MediaAttachmentError({
    code: "MEDIA_ATTACHMENT_INVALID_INPUT",
    status: 400,
    message,
  });
}

function notFound(): MediaAttachmentError {
  return new MediaAttachmentError({
    code: "SERVICE_MEDIA_NOT_FOUND",
    status: 404,
    message: "Registered media asset not found",
  });
}

function conflict(
  message: string,
  options?: {
    cause?: unknown;
    referenceResult?: MediaReferenceVerificationResult;
  },
): MediaAttachmentError {
  return new MediaAttachmentError({
    code: "SERVICE_MEDIA_CONFLICT",
    status: 409,
    message,
    ...options,
  });
}

function hasSerializableConflictCode(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === "P2034" || code === "40001" || code === "40P01";
}

function validateInput(input: AttachRegisteredMediaInput): void {
  if (typeof input !== "object" || input === null) {
    throw invalidInput("Media attachment requires fileId, actorUserId, and destination");
  }
  if (
    typeof input.fileId !== "string" ||
    input.fileId.length === 0 ||
    input.fileId !== input.fileId.trim() ||
    input.fileId.length > 255
  ) {
    throw invalidInput("fileId must be a non-empty trimmed string of at most 255 characters");
  }
  if (typeof input.actorUserId !== "string" || !UUID_REGEX.test(input.actorUserId)) {
    throw invalidInput("actorUserId must be a valid UUID");
  }
  if (typeof input.destination !== "string" || !isUploadDestination(input.destination)) {
    throw invalidInput("destination must be an approved upload destination");
  }
}

export async function attachRegisteredMedia(
  tx: Prisma.TransactionClient,
  input: AttachRegisteredMediaInput,
): Promise<AttachedRegisteredMedia> {
  validateInput(input);
  const { fileId, actorUserId, destination } = input;
  const config = input.config ?? getImageKitMediaConfig();

  try {
    const initial = await tx.mediaAsset.findUnique({
      where: { fileId },
      select: { id: true },
    });
    if (!initial) {
      throw notFound();
    }

    await acquireMediaAssetAdvisoryLock(tx, initial.id);

    const asset = await tx.mediaAsset.findUnique({ where: { id: initial.id } });
    if (
      !asset ||
      asset.uploadedById === null ||
      asset.uploadedById !== actorUserId
    ) {
      throw notFound();
    }

    if (asset.destination !== destination) {
      throw conflict("Registered media asset destination does not match the expected destination");
    }
    if (asset.status !== "PENDING") {
      throw conflict(`Registered media asset must be PENDING, found ${asset.status}`);
    }
    if (
      asset.deleteAttempts !== 0 ||
      asset.lastDeleteAttemptAt !== null ||
      asset.deletionClaimId !== null ||
      asset.deletionClaimedAt !== null ||
      asset.deletedAt !== null
    ) {
      throw conflict("Registered media asset has deletion state and cannot be attached");
    }

    try {
      validateRegisteredAssetIdentity(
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
        { expectedFileId: fileId, expectedDestination: destination },
      );
    } catch (error) {
      if (error instanceof RegisteredUploadVerificationError) {
        throw conflict("Registered media asset failed strict identity validation", {
          cause: error,
        });
      }
      throw error;
    }

    const references = await verifyMediaReferences(tx, {
      fileId: asset.fileId as string,
      url: asset.url as string,
    });
    if (references.totalMatchingRecords !== 0) {
      throw conflict("Registered media asset is still referenced by website content", {
        referenceResult: references,
      });
    }

    const checkedAt = new Date();
    if (asset.expiresAt !== null && asset.expiresAt <= checkedAt) {
      throw conflict("Registered media asset has expired");
    }

    const casAt = new Date();
    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: {
        id: asset.id,
        fileId,
        fileKey: asset.fileKey,
        fileName: asset.fileName,
        filePath: asset.filePath,
        url: asset.url,
        destination,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        width: asset.width,
        height: asset.height,
        status: "PENDING",
        uploadedById: actorUserId,
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
        deletedAt: null,
        expiresAt: { gt: casAt },
      },
      data: { status: "ATTACHED", expiresAt: null },
    });

    if (updated.length !== 1) {
      throw conflict("Registered media asset changed concurrently during attachment");
    }

    const attached = updated[0];
    return {
      id: attached.id,
      fileKey: attached.fileKey,
      fileId: attached.fileId as string,
      fileName: attached.fileName,
      filePath: attached.filePath,
      destination: attached.destination as UploadDestination,
      url: attached.url as string,
      mimeType: attached.mimeType as AllowedImageMimeType,
      sizeBytes: attached.sizeBytes,
      width: attached.width,
      height: attached.height,
      status: "ATTACHED",
      uploadedById: attached.uploadedById,
      expiresAt: null,
    };
  } catch (error) {
    if (error instanceof MediaAttachmentError) {
      throw error;
    }
    if (hasSerializableConflictCode(error)) {
      throw conflict(
        "Concurrent transaction conflict during media attachment; retry in a fresh transaction",
        { cause: error },
      );
    }
    throw error;
  }
}
