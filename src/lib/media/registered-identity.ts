import {
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_MAX_FILE_SIZE_BYTES,
  MEDIA_MAX_TOTAL_PIXELS,
  getUploadDestinationFolder,
  isAllowedImageMimeType,
  isUploadDestination,
  type AllowedImageMimeType,
  type UploadDestination,
} from "./constants";
import { getImageKitMediaConfig, type ImageKitMediaConfig } from "./config";
import { MediaPolicyError } from "./errors";
import { assertAssetRoot } from "./folders";
import {
  RegisteredUploadIdentityMismatchError,
  RegisteredUploadMalformedResponseError,
  type RegisteredUploadAssetIdentity,
  type RegisteredUploadMismatchField,
} from "./upload-errors";

export type ConfiguredImageKitEndpoint = Readonly<{
  origin: string;
  prefix: string;
  rootFolder: string;
}>;

export type RegisteredMediaIdentityInput = Readonly<{
  fileKey: unknown;
  fileName: unknown;
  filePath: unknown;
  destination: unknown;
  mimeType: unknown;
  sizeBytes: unknown;
  width: unknown;
  height: unknown;
  fileId?: unknown;
  url?: unknown;
}>;

export type ValidatedRegisteredAssetIdentity = Readonly<{
  fileKey: string;
  fileName: string;
  filePath: string;
  destination: UploadDestination;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  width: number;
  height: number;
  fileId: string;
  url: string;
  endpoint: ConfiguredImageKitEndpoint;
}>;

export type VerifiedRegisteredUpload = {
  fileId: string;
  name: string;
  filePath: string;
  url: string;
  thumbnailUrl?: string;
  fileType?: string;
  size: number;
  width: number;
  height: number;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_BY_MIME_TYPE: Record<AllowedImageMimeType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

const ALLOWED_THUMBNAIL_PATH_TRANSFORMATIONS = new Set([
  "n-ik_ml_thumbnail",
]);

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function parseConfiguredEndpoint(
  config: ImageKitMediaConfig,
): ConfiguredImageKitEndpoint {
  const rootFolder = assertAssetRoot(config.rootFolder);
  let endpoint: URL;
  try {
    endpoint = new URL(config.urlEndpoint);
  } catch {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      status: 500,
      message: "Invalid ImageKit URL endpoint configuration",
    });
  }
  if (
    endpoint.protocol !== "https:" ||
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      status: 500,
      message: "Invalid ImageKit URL endpoint configuration",
    });
  }
  const prefix = endpoint.pathname.replace(/\/+$/, "");
  if (prefix.includes("..") || prefix.includes("\\")) {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      status: 500,
      message: "Invalid ImageKit URL endpoint configuration",
    });
  }
  return { origin: endpoint.origin, prefix, rootFolder };
}

export function createVerificationMismatch(
  identity: RegisteredUploadAssetIdentity,
): (
  field: RegisteredUploadMismatchField,
  message: string,
  kind: "malformed_response" | "identity_mismatch",
) => never {
  return (field, message, kind) => {
    const options = { field, message, identity };
    if (kind === "malformed_response") {
      throw new RegisteredUploadMalformedResponseError(options);
    }
    throw new RegisteredUploadIdentityMismatchError(options);
  };
}

export function requireProviderFileId(
  value: unknown,
  expectedExisting: string | null,
  mismatch: ReturnType<typeof createVerificationMismatch>,
): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 255 ||
    value !== value.trim()
  ) {
    mismatch(
      "fileId",
      "Provider response fileId must be a non-empty string of at most 255 characters",
      "malformed_response",
    );
  }
  if (expectedExisting !== null && value !== expectedExisting) {
    mismatch(
      "fileId",
      "Provider response fileId does not match the registered asset",
      "identity_mismatch",
    );
  }
  return value;
}

export function requireExactString(
  value: unknown,
  expected: string,
  field: "name" | "filePath",
  mismatch: ReturnType<typeof createVerificationMismatch>,
): string {
  if (typeof value !== "string") {
    mismatch(
      field,
      `Provider response ${field} must be a string`,
      "malformed_response",
    );
  }
  if (value !== expected) {
    mismatch(
      field,
      `Provider response ${field} does not match the registered upload identity`,
      "identity_mismatch",
    );
  }
  return value;
}

export function requireExactInt(
  value: unknown,
  expected: number,
  field: "size" | "width" | "height",
  mismatch: ReturnType<typeof createVerificationMismatch>,
): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    mismatch(
      field,
      `Provider response ${field} must be an integer`,
      "malformed_response",
    );
  }
  if (value !== expected) {
    mismatch(
      field,
      `Provider response ${field} does not match the validated image metadata`,
      "identity_mismatch",
    );
  }
  return value;
}

function isNumericUpdatedAt(value: string): boolean {
  return /^[0-9]+$/.test(value);
}

function isSafeTransformationValue(value: string): boolean {
  return value.length > 0 && value.length <= 1024 && /^[A-Za-z0-9,:\-_=.%]+$/.test(value);
}

function isDocumentedThumbnailPath(
  pathname: string,
  endpointPrefix: string,
  expectedPath: string,
): boolean {
  const transformPrefix = `${endpointPrefix}/tr:`;
  if (!pathname.startsWith(transformPrefix)) return false;
  const remainder = pathname.slice(transformPrefix.length);
  const separator = remainder.indexOf("/");
  if (separator < 0) return false;
  const transformation = remainder.slice(0, separator);
  const assetPath = remainder.slice(separator);
  return (
    ALLOWED_THUMBNAIL_PATH_TRANSFORMATIONS.has(transformation) &&
    assetPath === expectedPath
  );
}

export function assertAllowedQueryParams(
  parsed: URL,
  field: "url" | "thumbnailUrl",
  mismatch: ReturnType<typeof createVerificationMismatch>,
): void {
  const keys = Array.from(parsed.searchParams.keys());
  const uniqueKeys = new Set(keys);
  if (keys.length !== uniqueKeys.size) {
    mismatch(
      field,
      `Provider response ${field} contains duplicate query parameters`,
      "identity_mismatch",
    );
  }

  for (const key of uniqueKeys) {
    const values = parsed.searchParams.getAll(key);
    if (values.length !== 1) {
      mismatch(
        field,
        `Provider response ${field} contains malformed query parameters`,
        "identity_mismatch",
      );
    }
    const value = values[0];
    if (field === "url") {
      if (key !== "updatedAt" || !isNumericUpdatedAt(value)) {
        mismatch(
          field,
          `Provider response ${field} contains unsupported query parameters`,
          "identity_mismatch",
        );
      }
    } else {
      const allowedThumbnailKey =
        (key === "tr" && isSafeTransformationValue(value)) ||
        (key === "updatedAt" && isNumericUpdatedAt(value));
      if (!allowedThumbnailKey) {
        mismatch(
          field,
          `Provider response ${field} contains unsupported query parameters`,
          "identity_mismatch",
        );
      }
    }
  }
}

export function requireConfiguredHttpsUrl(
  value: unknown,
  endpoint: ConfiguredImageKitEndpoint,
  expectedPath: string,
  field: "url" | "thumbnailUrl",
  mismatch: ReturnType<typeof createVerificationMismatch>,
): string {
  if (typeof value !== "string" || value.length === 0) {
    mismatch(
      field,
      `Provider response ${field} must be a non-empty https URL`,
      "malformed_response",
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    mismatch(
      field,
      `Provider response ${field} must be a valid https URL`,
      "malformed_response",
    );
  }
  const directPath = `${endpoint.prefix}${expectedPath}`;
  const pathnameMatches =
    parsed.pathname === directPath ||
    (field === "thumbnailUrl" &&
      isDocumentedThumbnailPath(parsed.pathname, endpoint.prefix, expectedPath));
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.origin !== endpoint.origin ||
    !pathnameMatches
  ) {
    mismatch(
      field,
      `Provider response ${field} is not owned by the configured ImageKit endpoint or expected asset path`,
      "identity_mismatch",
    );
  }
  if (parsed.hash) {
    mismatch(
      field,
      `Provider response ${field} must not contain a URL fragment`,
      "identity_mismatch",
    );
  }
  if (parsed.search) {
    assertAllowedQueryParams(parsed, field, mismatch);
  }
  return parsed.toString();
}

function assertBoundedInt(
  value: unknown,
  max: number,
  field: "size" | "width" | "height",
  mismatch: ReturnType<typeof createVerificationMismatch>,
): number {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > max
  ) {
    mismatch(
      field,
      `Registered asset ${field} must be an integer between 1 and ${max}`,
      "identity_mismatch",
    );
  }
  return value;
}

export function validateRegisteredAssetIdentity(
  input: RegisteredMediaIdentityInput,
  config: ImageKitMediaConfig = getImageKitMediaConfig(),
  options: {
    expectedFileId?: string;
    expectedDestination?: UploadDestination;
  } = {},
): ValidatedRegisteredAssetIdentity {
  const endpoint = parseConfiguredEndpoint(config);
  const identity: RegisteredUploadAssetIdentity = {
    ...(typeof input.fileKey === "string" && UUID_REGEX.test(input.fileKey)
      ? { fileKey: input.fileKey }
      : {}),
    ...(typeof input.fileName === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(
      input.fileName,
    )
      ? { fileName: input.fileName }
      : {}),
  };
  const mismatch: ReturnType<typeof createVerificationMismatch> =
    createVerificationMismatch(identity);

  if (typeof input.fileKey !== "string" || !UUID_REGEX.test(input.fileKey)) {
    mismatch(
      "filePath",
      "Registered asset fileKey must be a valid UUID",
      "malformed_response",
    );
  }
  if (
    typeof input.destination !== "string" ||
    !isUploadDestination(input.destination)
  ) {
    mismatch(
      "filePath",
      "Registered asset destination must be an approved upload destination",
      "identity_mismatch",
    );
  }
  const destination: UploadDestination = input.destination;
  if (
    options.expectedDestination !== undefined &&
    destination !== options.expectedDestination
  ) {
    mismatch(
      "filePath",
      "Registered asset destination does not match the expected destination",
      "identity_mismatch",
    );
  }
  if (
    typeof input.mimeType !== "string" ||
    !isAllowedImageMimeType(input.mimeType)
  ) {
    mismatch(
      "name",
      "Registered asset MIME type must be an allowed image MIME type",
      "identity_mismatch",
    );
  }
  const mimeType: AllowedImageMimeType = input.mimeType;
  const expectedFileName = `${input.fileKey}.${EXT_BY_MIME_TYPE[mimeType]}`;
  if (input.fileName !== expectedFileName) {
    mismatch(
      "name",
      "Registered asset fileName does not match fileKey and MIME type",
      "identity_mismatch",
    );
  }
  const expectedFilePath = `${getUploadDestinationFolder(destination)}/${expectedFileName}`;
  if (
    input.filePath !== expectedFilePath ||
    !input.filePath.startsWith(`${endpoint.rootFolder}/`)
  ) {
    mismatch(
      "filePath",
      "Registered asset filePath is outside the configured root folder or expected destination",
      "identity_mismatch",
    );
  }

  const sizeBytes = assertBoundedInt(
    input.sizeBytes,
    MEDIA_MAX_FILE_SIZE_BYTES,
    "size",
    mismatch,
  );
  const width = assertBoundedInt(
    input.width,
    MEDIA_MAX_DIMENSION_PX,
    "width",
    mismatch,
  );
  const height = assertBoundedInt(
    input.height,
    MEDIA_MAX_DIMENSION_PX,
    "height",
    mismatch,
  );
  if (width * height > MEDIA_MAX_TOTAL_PIXELS) {
    mismatch(
      "width",
      "Registered asset dimensions exceed maximum total pixels",
      "identity_mismatch",
    );
  }

  const fileId = requireProviderFileId(
    input.fileId,
    options.expectedFileId ?? null,
    mismatch,
  );
  const url = requireConfiguredHttpsUrl(
    input.url,
    endpoint,
    input.filePath as string,
    "url",
    mismatch,
  );

  return {
    fileKey: input.fileKey as string,
    fileName: input.fileName as string,
    filePath: input.filePath as string,
    destination,
    mimeType,
    sizeBytes,
    width,
    height,
    fileId,
    url,
    endpoint,
  };
}

export function verifyRegisteredUploadResponse(
  response: unknown,
  preparation: {
    asset: { fileId: string | null };
    fileKey: string;
    fileName: string;
    filePath: string;
    validatedImage: {
      sizeBytes: number;
      width: number;
      height: number;
    };
  },
  config: ImageKitMediaConfig = getImageKitMediaConfig(),
): VerifiedRegisteredUpload {
  const endpoint = parseConfiguredEndpoint(config);
  const identity: RegisteredUploadAssetIdentity = {
    fileKey: preparation.fileKey,
    fileName: preparation.fileName,
  };
  const mismatch: ReturnType<typeof createVerificationMismatch> =
    createVerificationMismatch(identity);
  if (!preparation.filePath.startsWith(`${endpoint.rootFolder}/`)) {
    mismatch(
      "filePath",
      "Registered upload filePath is outside the configured root folder",
      "identity_mismatch",
    );
  }
  if (!isRecord(response)) {
    mismatch(
      "fileId",
      "Provider upload response must be an object",
      "malformed_response",
    );
  }

  const fileId = requireProviderFileId(
    response.fileId,
    preparation.asset.fileId,
    mismatch,
  );
  const name = requireExactString(
    response.name,
    preparation.fileName,
    "name",
    mismatch,
  );
  const filePath = requireExactString(
    response.filePath,
    preparation.filePath,
    "filePath",
    mismatch,
  );
  const url = requireConfiguredHttpsUrl(
    response.url,
    endpoint,
    preparation.filePath,
    "url",
    mismatch,
  );
  const size = requireExactInt(
    response.size,
    preparation.validatedImage.sizeBytes,
    "size",
    mismatch,
  );
  if (size > MEDIA_MAX_FILE_SIZE_BYTES) {
    mismatch(
      "size",
      "Provider response size exceeds the maximum allowed size",
      "identity_mismatch",
    );
  }
  const width = requireExactInt(
    response.width,
    preparation.validatedImage.width,
    "width",
    mismatch,
  );
  const height = requireExactInt(
    response.height,
    preparation.validatedImage.height,
    "height",
    mismatch,
  );

  let thumbnailUrl: string | undefined;
  if (response.thumbnailUrl !== undefined && response.thumbnailUrl !== null) {
    thumbnailUrl = requireConfiguredHttpsUrl(
      response.thumbnailUrl,
      endpoint,
      preparation.filePath,
      "thumbnailUrl",
      mismatch,
    );
  }
  const fileType =
    typeof response.fileType === "string" && response.fileType.trim().length > 0
      ? response.fileType.trim()
      : undefined;

  return {
    fileId,
    name,
    filePath,
    url,
    thumbnailUrl,
    fileType,
    size,
    width,
    height,
  };
}
