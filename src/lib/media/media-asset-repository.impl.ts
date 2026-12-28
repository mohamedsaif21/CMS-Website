import { Prisma, type MediaAsset as MediaAssetRecord } from "../../generated/prisma/client";
import { prisma } from "../db";
import {
  getUploadDestinationFolder,
  isAllowedImageMimeType,
  isUploadDestination,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_MAX_FILE_SIZE_BYTES,
  MEDIA_MAX_TOTAL_PIXELS,
  type AllowedImageMimeType,
  type UploadDestination,
} from "./constants";

export type MediaAsset = MediaAssetRecord;

export type MediaAssetRepositoryErrorCode =
  | "MEDIA_ASSET_INVALID_INPUT"
  | "MEDIA_ASSET_NOT_FOUND"
  | "MEDIA_ASSET_INVALID_TRANSITION"
  | "MEDIA_ASSET_CONFLICT";

export class MediaAssetRepositoryError extends Error {
  readonly code: MediaAssetRepositoryErrorCode;

  constructor(code: MediaAssetRepositoryErrorCode, message: string) {
    super(message);
    this.name = "MediaAssetRepositoryError";
    this.code = code;
  }
}

export type MediaAssetCreateInput = {
  fileKey: string;
  fileName: string;
  filePath: string;
  destination: UploadDestination;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  uploadedById: string;
};

export type MediaAssetFinalizeInput = {
  fileKey: string;
  fileId: string;
  url: string;
};

export type MediaAssetRepository = {
  createUploading: (input: MediaAssetCreateInput) => Promise<MediaAsset>;
  finalizeUploading: (input: MediaAssetFinalizeInput) => Promise<MediaAsset>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_BY_MIME_TYPE: Record<AllowedImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const EXPIRY_WINDOW_MS = 24 * 60 * 60 * 1000;

function assertUuid(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !UUID_REGEX.test(value)) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      `${label} must be a valid UUID`,
    );
  }
}

function assertPositiveIntInRange(
  value: unknown,
  label: string,
  max: number,
): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      `${label} must be an integer between 1 and ${max}`,
    );
  }
}

function validateCreateInput(input: MediaAssetCreateInput): void {
  assertUuid(input.fileKey, "fileKey");
  assertUuid(input.uploadedById, "uploadedById");

  if (!isUploadDestination(input.destination)) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "destination must be an approved upload destination",
    );
  }

  if (!isAllowedImageMimeType(input.mimeType)) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "mimeType must be an allowed image MIME type",
    );
  }

  assertPositiveIntInRange(input.sizeBytes, "sizeBytes", MEDIA_MAX_FILE_SIZE_BYTES);
  assertPositiveIntInRange(input.width, "width", MEDIA_MAX_DIMENSION_PX);
  assertPositiveIntInRange(input.height, "height", MEDIA_MAX_DIMENSION_PX);

  if (input.width * input.height > MEDIA_MAX_TOTAL_PIXELS) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "width and height exceed maximum total pixels",
    );
  }

  const expectedFileName = `${input.fileKey}.${EXT_BY_MIME_TYPE[input.mimeType]}`;
  if (input.fileName !== expectedFileName) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      `fileName must be "${expectedFileName}" to match fileKey and mimeType`,
    );
  }

  const expectedFilePath = `${getUploadDestinationFolder(input.destination)}/${expectedFileName}`;
  if (input.filePath !== expectedFilePath) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      `filePath must be "${expectedFilePath}" to match destination and fileName`,
    );
  }
}

function validateFinalizeInput(input: MediaAssetFinalizeInput): string {
  assertUuid(input.fileKey, "fileKey");

  if (
    typeof input.fileId !== "string" ||
    input.fileId.trim().length === 0 ||
    input.fileId.length > 255
  ) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "fileId must be a non-empty string of at most 255 characters",
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.url);
  } catch {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "url must be a valid URL",
    );
  }
  if (parsedUrl.protocol !== "https:") {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "url must use https",
    );
  }

  return parsedUrl.toString();
}

export const mediaAssetRepository: MediaAssetRepository = {
  async createUploading(input: MediaAssetCreateInput): Promise<MediaAsset> {
    validateCreateInput(input);

    return prisma.mediaAsset.create({
      data: {
        fileKey: input.fileKey,
        fileName: input.fileName,
        filePath: input.filePath,
        destination: input.destination,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        width: input.width,
        height: input.height,
        status: "UPLOADING",
        uploadedById: input.uploadedById,
        expiresAt: null,
        fileId: null,
        url: null,
      },
    });
  },

  async finalizeUploading(input: MediaAssetFinalizeInput): Promise<MediaAsset> {
    const url = validateFinalizeInput(input);
    const expiresAt = new Date(Date.now() + EXPIRY_WINDOW_MS);

    try {
      const updated = await prisma.mediaAsset.updateManyAndReturn({
        where: {
          fileKey: input.fileKey,
          status: "UPLOADING",
        },
        data: {
          status: "PENDING",
          fileId: input.fileId,
          url,
          expiresAt,
        },
      });

      if (updated.length === 1) {
        return updated[0];
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new MediaAssetRepositoryError(
          "MEDIA_ASSET_CONFLICT",
          `Provider fileId "${input.fileId}" is already registered to another media asset`,
        );
      }
      throw error;
    }

    const existing = await prisma.mediaAsset.findUnique({
      where: { fileKey: input.fileKey },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new MediaAssetRepositoryError(
        "MEDIA_ASSET_NOT_FOUND",
        `MediaAsset not found for fileKey: ${input.fileKey}. Cannot finalize: asset does not exist.`,
      );
    }

    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_TRANSITION",
      `Invalid transition: asset ${existing.id} is in "${existing.status}" status, expected 'UPLOADING'. Cannot finalize.`,
    );
  },
};
