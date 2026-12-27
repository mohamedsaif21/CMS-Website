import { randomUUID } from "node:crypto";

import { IMAGEKIT_ASSET_ROOT, MEDIA_MAX_FILE_SIZE_BYTES, type UploadDestination } from "./constants";
import { MediaPolicyError, MediaValidationError } from "./errors";
import { resolveUploadDestinationFolder } from "./folders";
import type { MediaAsset } from "./types";
import { validateImageUpload, type ValidateImageInput, type ValidatedImage } from "./validation-core";

export type ImageKitUploadClient = {
  files: {
    upload: (params: {
      file: string;
      fileName: string;
      folder: string;
      useUniqueFileName?: boolean;
      overwriteFile?: boolean;
    }) => Promise<unknown>;
  };
};

export type UploadImageInput = Omit<ValidateImageInput, "buffer"> & {
  buffer: Buffer | Uint8Array | ArrayBuffer;
  destination: UploadDestination;
};

export type NormalizedUploadResult = MediaAsset & {
  imagePublicId: string; // ImageKit fileId stored in existing Prisma field
  destination: UploadDestination;
  folder: string;
  mimeType: ValidatedImage["mimeType"];
  format: ValidatedImage["format"];
  width: number;
  height: number;
  size: number;
};

const EXT_BY_FORMAT: Record<ValidatedImage["format"], string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

function isUploadableBuffer(value: unknown): value is Buffer | Uint8Array | ArrayBuffer {
  return Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof ArrayBuffer;
}

function sanitizeProviderError(error: unknown): MediaPolicyError {
  void error;
  // Never expose provider internals/credentials. Callers should treat as ambiguous; no blind retry.
  return new MediaPolicyError({
    code: "MEDIA_INVALID_FOLDER",
    status: 502,
    message: "Media upload failed. If this was not confirmed, verify orphan cleanup before retrying.",
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function asPositiveInt(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const int = Math.trunc(value);
  return int >= 0 ? int : null;
}

function assertHttpsUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      status: 502,
      message: "Media provider returned an invalid upload response",
    });
  }
  if (url.protocol !== "https:") {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      status: 502,
      message: "Media provider returned an invalid upload response",
    });
  }
  return url.toString();
}

function normalizeProviderResponse(
  response: unknown,
  expected: { folder: string; sizeBytes: number; width: number; height: number; mimeType: ValidatedImage["mimeType"]; format: ValidatedImage["format"]; destination: UploadDestination },
): NormalizedUploadResult {
  if (!isRecord(response)) {
    throw new MediaPolicyError({ code: "MEDIA_INVALID_FOLDER", status: 502, message: "Media provider returned an invalid upload response" });
  }

  const fileId = asNonEmptyString(response.fileId);
  const url = asNonEmptyString(response.url);
  const filePath = asNonEmptyString(response.filePath) ?? undefined;
  const name = asNonEmptyString(response.name) ?? undefined;
  const thumbnailUrlRaw = asNonEmptyString(response.thumbnailUrl);
  const fileType = asNonEmptyString(response.fileType) ?? undefined;
  const width = asPositiveInt(response.width);
  const height = asPositiveInt(response.height);
  const size = asPositiveInt(response.size);

  if (!fileId || !url || width === null || height === null || size === null) {
    throw new MediaPolicyError({ code: "MEDIA_INVALID_FOLDER", status: 502, message: "Media provider returned an invalid upload response" });
  }

  const safeUrl = assertHttpsUrl(url);
  const safeThumbnail = thumbnailUrlRaw ? assertHttpsUrl(thumbnailUrlRaw) : undefined;

  if (!filePath || !filePath.startsWith(`${expected.folder}/`)) {
    throw new MediaPolicyError({ code: "MEDIA_ROOT_VIOLATION", status: 502, message: "Media provider returned an unexpected asset location" });
  }

  if (size !== expected.sizeBytes || size > MEDIA_MAX_FILE_SIZE_BYTES) {
    throw new MediaPolicyError({ code: "MEDIA_FILE_TOO_LARGE", status: 502, message: "Media provider returned an unexpected upload result" });
  }
  if (width !== expected.width || height !== expected.height) {
    throw new MediaPolicyError({ code: "MEDIA_INVALID_DIMENSIONS", status: 502, message: "Media provider returned an unexpected upload result" });
  }

  return {
    fileId,
    imagePublicId: fileId,
    url: safeUrl,
    filePath,
    name,
    thumbnailUrl: safeThumbnail,
    fileType,
    width,
    height,
    size,
    destination: expected.destination,
    folder: expected.folder,
    mimeType: expected.mimeType,
    format: expected.format,
  };
}

export async function uploadValidatedImage(
  input: UploadImageInput,
  client: ImageKitUploadClient,
): Promise<NormalizedUploadResult> {
  if (!isUploadableBuffer(input.buffer)) {
    throw new MediaValidationError([
      { field: "file", code: "MEDIA_UNSUPPORTED_FORMAT", message: "Invalid image upload payload" },
    ]);
  }

  // Resolve/validate destination before any provider call. Rejects _testing and arbitrary values.
  const folder = resolveUploadDestinationFolder(input.destination, IMAGEKIT_ASSET_ROOT);

  // Full local validation first (size/type/content/dimensions/pixels/animation/decode). No provider contact before this.
  const validated = await validateImageUpload({
    buffer: input.buffer,
    declaredMimeType: input.declaredMimeType,
    originalName: input.originalName,
    declaredSizeBytes: input.declaredSizeBytes,
  });

  const fileName = `${randomUUID()}.${EXT_BY_FORMAT[validated.format]}`;

  let response: unknown;
  try {
    response = await client.files.upload({
      file: validated.buffer.toString("base64"),
      fileName,
      folder,
      useUniqueFileName: false,
      overwriteFile: false,
    });
  } catch (error) {
    // Do not blindly retry: upload may have partially succeeded. Caller/orphan cleanup flow handles ambiguity.
    throw sanitizeProviderError(error);
  }

  return normalizeProviderResponse(response, {
    folder,
    sizeBytes: validated.sizeBytes,
    width: validated.width,
    height: validated.height,
    mimeType: validated.mimeType,
    format: validated.format,
    destination: input.destination,
  });
}
