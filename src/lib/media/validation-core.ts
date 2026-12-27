import sharp from "sharp";

import {
  MEDIA_ALLOWED_IMAGE_MIME_TYPES,
  MEDIA_DISALLOW_ANIMATED_IMAGES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_MAX_FILE_SIZE_BYTES,
  MEDIA_MAX_TOTAL_PIXELS,
  type AllowedImageMimeType,
} from "./constants";
import { MediaValidationError, type MediaValidationIssue } from "./errors";

export type ValidatedImage = {
  buffer: Buffer;
  mimeType: AllowedImageMimeType;
  format: "jpeg" | "png" | "webp";
  width: number;
  height: number;
  sizeBytes: number;
  originalName?: string;
};

export type ValidateImageInput = {
  buffer: Buffer | Uint8Array | ArrayBuffer;
  declaredMimeType?: string | null;
  originalName?: string | null;
  declaredSizeBytes?: number | null;
};

const FORMAT_TO_MIME: Record<ValidatedImage["format"], AllowedImageMimeType> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

function toBuffer(input: Buffer | Uint8Array | ArrayBuffer): Buffer {
  if (Buffer.isBuffer(input)) return input;
  if (input instanceof ArrayBuffer) return Buffer.from(input);
  return Buffer.from(input.buffer, input.byteOffset, input.byteLength);
}

function sniffImageFormat(buffer: Buffer): ValidatedImage["format"] | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "jpeg";
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "png";
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }
  return null;
}

function normalizeDeclaredMimeType(value?: string | null): string | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  return normalized || undefined;
}

function pushIssue(issues: MediaValidationIssue[], issue: MediaValidationIssue): void {
  issues.push(issue);
}

function throwIfIssues(issues: MediaValidationIssue[]): void {
  if (issues.length > 0) {
    throw new MediaValidationError(issues);
  }
}

export async function validateImageUpload(
  input: ValidateImageInput,
): Promise<ValidatedImage> {
  const issues: MediaValidationIssue[] = [];
  const buffer = toBuffer(input.buffer);
  const originalName = input.originalName?.trim() || undefined;
  const declaredMimeType = normalizeDeclaredMimeType(input.declaredMimeType);

  if (buffer.length === 0) {
    throw new MediaValidationError([
      { field: "file", code: "MEDIA_UNSUPPORTED_FORMAT", message: "Image file is empty" },
    ]);
  }

  if (buffer.length > MEDIA_MAX_FILE_SIZE_BYTES) {
    pushIssue(issues, {
      field: "file",
      code: "MEDIA_FILE_TOO_LARGE",
      message: `Image must be ${MEDIA_MAX_FILE_SIZE_BYTES} bytes or smaller`,
    });
  }

  if (
    typeof input.declaredSizeBytes === "number" &&
    Number.isFinite(input.declaredSizeBytes) &&
    input.declaredSizeBytes > MEDIA_MAX_FILE_SIZE_BYTES
  ) {
    pushIssue(issues, {
      field: "file",
      code: "MEDIA_FILE_TOO_LARGE",
      message: `Image must be ${MEDIA_MAX_FILE_SIZE_BYTES} bytes or smaller`,
    });
  }

  const sniffedFormat = sniffImageFormat(buffer);
  if (!sniffedFormat) {
    pushIssue(issues, {
      field: "file",
      code: "MEDIA_UNSUPPORTED_FORMAT",
      message: `Only ${MEDIA_ALLOWED_IMAGE_MIME_TYPES.map((m) => m.replace("image/", "")).join(", ")} images are allowed`,
    });
    throwIfIssues(issues);
  }

  const sniffedMimeType = FORMAT_TO_MIME[sniffedFormat as ValidatedImage["format"]];

  if (declaredMimeType && !MEDIA_ALLOWED_IMAGE_MIME_TYPES.includes(declaredMimeType as AllowedImageMimeType)) {
    pushIssue(issues, {
      field: "file",
      code: "MEDIA_UNSUPPORTED_FORMAT",
      message: "Unsupported image MIME type",
    });
  }

  if (declaredMimeType && declaredMimeType !== sniffedMimeType) {
    // Common alias: image/jpg is non-standard but sometimes sent; treat as mismatch.
    pushIssue(issues, {
      field: "file",
      code: "MEDIA_UNSUPPORTED_FORMAT",
      message: "Declared file type does not match image content",
    });
  }

  throwIfIssues(issues);

  let metadata: import("sharp").Metadata;
  try {
    metadata = await sharp(buffer, {
      animated: true,
      limitInputPixels: MEDIA_MAX_TOTAL_PIXELS,
      failOn: "warning",
    }).metadata();
  } catch (error) {
    if (isPixelLimitError(error)) {
      throw new MediaValidationError([
        {
          field: "file",
          code: "MEDIA_TOO_MANY_PIXELS",
          message: `Image must not exceed ${MEDIA_MAX_TOTAL_PIXELS} total pixels`,
        },
      ]);
    }
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_UNSUPPORTED_FORMAT",
        message: "Image file is invalid or corrupted",
      },
    ]);
  }

  const metadataFormat = normalizeSharpFormat(metadata.format);
  if (!metadataFormat || metadataFormat !== sniffedFormat) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_UNSUPPORTED_FORMAT",
        message: "Image content format could not be verified",
      },
    ]);
  }

  const width = metadata.width;
  const height = metadata.pageHeight ?? metadata.height;
  if (!width || !height || width < 1 || height < 1 || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_INVALID_DIMENSIONS",
        message: "Image dimensions could not be determined",
      },
    ]);
  }

  if (width > MEDIA_MAX_DIMENSION_PX || height > MEDIA_MAX_DIMENSION_PX) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_INVALID_DIMENSIONS",
        message: `Image dimensions must be ${MEDIA_MAX_DIMENSION_PX}px or smaller`,
      },
    ]);
  }

  const totalPixels = width * height;
  if (totalPixels > MEDIA_MAX_TOTAL_PIXELS) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_TOO_MANY_PIXELS",
        message: `Image must not exceed ${MEDIA_MAX_TOTAL_PIXELS} total pixels`,
      },
    ]);
  }

  const pages = metadata.pages ?? 1;
  if (MEDIA_DISALLOW_ANIMATED_IMAGES && pages > 1) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_ANIMATED_IMAGE_NOT_ALLOWED",
        message: "Animated images are not allowed",
      },
    ]);
  }

  // Verify full decode (not metadata only). This catches truncated/corrupt payloads.
  try {
    await sharp(buffer, {
      animated: false,
      limitInputPixels: MEDIA_MAX_TOTAL_PIXELS,
      sequentialRead: true,
      failOn: "warning",
    })
      .rotate()
      .toBuffer();
  } catch (error) {
    if (isPixelLimitError(error)) {
      throw new MediaValidationError([
        {
          field: "file",
          code: "MEDIA_TOO_MANY_PIXELS",
          message: `Image must not exceed ${MEDIA_MAX_TOTAL_PIXELS} total pixels`,
        },
      ]);
    }
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_UNSUPPORTED_FORMAT",
        message: "Image file could not be decoded",
      },
    ]);
  }

  return {
    buffer,
    mimeType: sniffedMimeType,
    format: metadataFormat,
    width,
    height,
    sizeBytes: buffer.length,
    originalName,
  };
}

function normalizeSharpFormat(format?: string): ValidatedImage["format"] | null {
  if (format === "jpeg" || format === "jpg") return "jpeg";
  if (format === "png") return "png";
  if (format === "webp") return "webp";
  return null;
}

function isPixelLimitError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /pixel limit|exceeds pixel/i.test(message);
}

export function assertAcceptedImageMimeType(
  mimeType: string,
): asserts mimeType is AllowedImageMimeType {
  if (!MEDIA_ALLOWED_IMAGE_MIME_TYPES.includes(mimeType as AllowedImageMimeType)) {
    throw new MediaValidationError([
      {
        field: "file",
        code: "MEDIA_UNSUPPORTED_FORMAT",
        message: "Unsupported image MIME type",
      },
    ]);
  }
}




