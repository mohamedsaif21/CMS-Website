import { getImageKitClient } from "./client.impl";
import { getImageKitMediaConfig, type ImageKitMediaConfig } from "./config";
import { MEDIA_MAX_FILE_SIZE_BYTES } from "./constants";
import { MediaPolicyError, MediaValidationError } from "./errors";
import { assertAssetRoot } from "./folders";
import {
  mediaAssetRepository,
  MediaAssetRepositoryError,
  type MediaAsset,
  type MediaAssetFinalizeInput,
} from "./media-asset-repository.impl";
import {
  prepareRegisteredUpload,
  type PrepareRegisteredUploadDeps,
  type PrepareRegisteredUploadInput,
  type RegisteredUploadPreparation,
  type RegisteredUploadProviderParams,
} from "./upload-intent.impl";
import {
  RegisteredUploadError,
  RegisteredUploadFinalizationError,
  RegisteredUploadIdentityMismatchError,
  RegisteredUploadIntentError,
  RegisteredUploadMalformedResponseError,
  RegisteredUploadNetworkError,
  RegisteredUploadProviderRejectionError,
  RegisteredUploadTimeoutError,
  RegisteredUploadValidationError,
  RegisteredUploadVerificationError,
  type RegisteredUploadAssetIdentity,
  type RegisteredUploadFailure,
  type RegisteredUploadMismatchField,
} from "./upload-errors";
import type { ValidatedImage } from "./validation-core";

export {
  RegisteredUploadError,
  RegisteredUploadValidationError,
  RegisteredUploadIntentError,
  RegisteredUploadProviderRejectionError,
  RegisteredUploadTimeoutError,
  RegisteredUploadNetworkError,
  RegisteredUploadMalformedResponseError,
  RegisteredUploadIdentityMismatchError,
  RegisteredUploadVerificationError,
  RegisteredUploadFinalizationError,
};
export type {
  RegisteredUploadFailure,
  RegisteredUploadFailureStage,
  RegisteredUploadErrorKind,
  RegisteredUploadDiagnosticContext,
  RegisteredUploadAssetIdentity,
  RegisteredUploadMismatchField,
} from "./upload-errors";

export type RegisteredUploadProvider = {
  upload: (
    params: RegisteredUploadProviderParams,
    options: { maxRetries: 0 },
  ) => Promise<unknown>;
};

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

export type FinalizedRegisteredUpload = {
  asset: MediaAsset;
  fileKey: string;
  fileName: string;
  fileId: string;
  imagePublicId: string;
  url: string;
  filePath: string;
  name: string;
  thumbnailUrl?: string;
  fileType?: string;
  width: number;
  height: number;
  size: number;
  mimeType: ValidatedImage["mimeType"];
  format: ValidatedImage["format"];
  destination: RegisteredUploadPreparation["destination"];
  folder: string;
  status: MediaAsset["status"];
  expiresAt: Date | null;
  uploadedById: string | null;
};

export type RegisteredUploadOrchestratorDeps = {
  prepare?: (
    input: PrepareRegisteredUploadInput,
    deps?: PrepareRegisteredUploadDeps,
  ) => Promise<RegisteredUploadPreparation>;
  prepareDeps?: PrepareRegisteredUploadDeps;
  provider?: RegisteredUploadProvider;
  config?: ImageKitMediaConfig | (() => ImageKitMediaConfig);
  finalizeUploading?: (input: MediaAssetFinalizeInput) => Promise<MediaAsset>;
};

function identityOf(
  preparation: RegisteredUploadPreparation,
): RegisteredUploadAssetIdentity {
  return { fileKey: preparation.fileKey, fileName: preparation.fileName };
}

function mismatch(
  field: RegisteredUploadMismatchField,
  message: string,
  kind: "malformed_response" | "identity_mismatch",
  preparation: RegisteredUploadPreparation,
): never {
  const options = { field, message, identity: identityOf(preparation) };
  if (kind === "malformed_response") {
    throw new RegisteredUploadMalformedResponseError(options);
  }
  throw new RegisteredUploadIdentityMismatchError(options);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function requireProviderFileId(
  value: unknown,
  expectedExisting: string | null,
  preparation: RegisteredUploadPreparation,
): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 255 || value !== value.trim()) {
    mismatch(
      "fileId",
      "Provider response fileId must be a non-empty string of at most 255 characters",
      "malformed_response",
      preparation,
    );
  }
  if (expectedExisting !== null && value !== expectedExisting) {
    mismatch(
      "fileId",
      "Provider response fileId does not match the registered asset",
      "identity_mismatch",
      preparation,
    );
  }
  return value;
}

function requireExactString(
  value: unknown,
  expected: string,
  field: "name" | "filePath",
  preparation: RegisteredUploadPreparation,
): string {
  if (typeof value !== "string") {
    mismatch(
      field,
      `Provider response ${field} must be a string`,
      "malformed_response",
      preparation,
    );
  }
  if (value !== expected) {
    mismatch(
      field,
      `Provider response ${field} does not match the registered upload identity`,
      "identity_mismatch",
      preparation,
    );
  }
  return value;
}

function requireExactInt(
  value: unknown,
  expected: number,
  field: "size" | "width" | "height",
  preparation: RegisteredUploadPreparation,
): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    mismatch(
      field,
      `Provider response ${field} must be an integer`,
      "malformed_response",
      preparation,
    );
  }
  if (value !== expected) {
    mismatch(
      field,
      `Provider response ${field} does not match the validated image metadata`,
      "identity_mismatch",
      preparation,
    );
  }
  return value;
}

type ConfiguredEndpoint = {
  origin: string;
  prefix: string;
  rootFolder: string;
};

function parseConfiguredEndpoint(
  config: ImageKitMediaConfig,
): ConfiguredEndpoint {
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

function requireConfiguredHttpsUrl(
  value: unknown,
  endpoint: ConfiguredEndpoint,
  expectedPath: string,
  field: "url" | "thumbnailUrl",
  allowQuery: boolean,
  preparation: RegisteredUploadPreparation,
): string {
  if (typeof value !== "string" || value.length === 0) {
    mismatch(
      field,
      `Provider response ${field} must be a non-empty https URL`,
      "malformed_response",
      preparation,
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
      preparation,
    );
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.origin !== endpoint.origin ||
    parsed.pathname !== `${endpoint.prefix}${expectedPath}` ||
    (!allowQuery && (parsed.search || parsed.hash))
  ) {
    mismatch(
      field,
      `Provider response ${field} is not owned by the configured ImageKit endpoint or expected asset path`,
      "identity_mismatch",
      preparation,
    );
  }
  return parsed.toString();
}

export function verifyRegisteredUploadResponse(
  response: unknown,
  preparation: RegisteredUploadPreparation,
  config: ImageKitMediaConfig = getImageKitMediaConfig(),
): VerifiedRegisteredUpload {
  const endpoint = parseConfiguredEndpoint(config);
  if (!preparation.filePath.startsWith(`${endpoint.rootFolder}/`)) {
    mismatch(
      "filePath",
      "Registered upload filePath is outside the configured root folder",
      "identity_mismatch",
      preparation,
    );
  }
  if (!isRecord(response)) {
    mismatch(
      "fileId",
      "Provider upload response must be an object",
      "malformed_response",
      preparation,
    );
  }

  const fileId = requireProviderFileId(
    response.fileId,
    preparation.asset.fileId,
    preparation,
  );
  const name = requireExactString(
    response.name,
    preparation.fileName,
    "name",
    preparation,
  );
  const filePath = requireExactString(
    response.filePath,
    preparation.filePath,
    "filePath",
    preparation,
  );
  const url = requireConfiguredHttpsUrl(
    response.url,
    endpoint,
    preparation.filePath,
    "url",
    false,
    preparation,
  );
  const size = requireExactInt(
    response.size,
    preparation.validatedImage.sizeBytes,
    "size",
    preparation,
  );
  if (size > MEDIA_MAX_FILE_SIZE_BYTES) {
    mismatch(
      "size",
      "Provider response size exceeds the maximum allowed size",
      "identity_mismatch",
      preparation,
    );
  }
  const width = requireExactInt(
    response.width,
    preparation.validatedImage.width,
    "width",
    preparation,
  );
  const height = requireExactInt(
    response.height,
    preparation.validatedImage.height,
    "height",
    preparation,
  );

  let thumbnailUrl: string | undefined;
  if (response.thumbnailUrl !== undefined && response.thumbnailUrl !== null) {
    thumbnailUrl = requireConfiguredHttpsUrl(
      response.thumbnailUrl,
      endpoint,
      preparation.filePath,
      "thumbnailUrl",
      true,
      preparation,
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

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

function errorName(error: unknown): string {
  return isRecord(error) && typeof error.name === "string" ? error.name : "";
}

function errorMessage(error: unknown): string {
  return isRecord(error) && typeof error.message === "string"
    ? error.message
    : "";
}

function errorStatus(error: unknown): number | undefined {
  return isRecord(error) && typeof error.status === "number"
    ? error.status
    : undefined;
}

function isTimeoutError(error: unknown): boolean {
  const name = errorName(error);
  if (
    name === "APIConnectionTimeoutError" ||
    name === "TimeoutError" ||
    name === "AbortError"
  ) {
    return true;
  }
  if (errorStatus(error) === 408) return true;
  return /timed? ?out/i.test(errorMessage(error));
}

function isNetworkError(error: unknown): boolean {
  const name = errorName(error);
  if (
    name === "APIConnectionError" ||
    name === "FetchError" ||
    name === "TypeError"
  ) {
    return true;
  }
  return /fetch failed|network|econnreset|enotfound|socket hang up|connection error/i.test(
    errorMessage(error),
  );
}

function classifyPreparationFailure(error: unknown): RegisteredUploadFailure {
  if (
    error instanceof RegisteredUploadError ||
    error instanceof RegisteredUploadValidationError
  ) {
    return error;
  }
  if (error instanceof MediaValidationError) {
    return new RegisteredUploadValidationError(error.issues);
  }
  if (
    error instanceof MediaAssetRepositoryError &&
    error.code === "MEDIA_ASSET_INVALID_INPUT"
  ) {
    return new RegisteredUploadValidationError([
      {
        field: "upload",
        code: "MEDIA_INVALID_FOLDER",
        message: "Invalid upload request; provider was not contacted.",
      },
    ]);
  }
  if (error instanceof MediaPolicyError) {
    return new RegisteredUploadValidationError([
      {
        field: "upload",
        code: error.code,
        message: "Invalid upload request; provider was not contacted.",
      },
    ]);
  }
  if (hasPrismaCode(error, "P2002") || hasPrismaCode(error, "P2003")) {
    return new RegisteredUploadIntentError({ status: 409 });
  }
  return new RegisteredUploadIntentError({ status: 502 });
}

function classifyProviderFailure(
  error: unknown,
  preparation: RegisteredUploadPreparation,
): RegisteredUploadError {
  const identity = identityOf(preparation);
  if (isTimeoutError(error)) {
    return new RegisteredUploadTimeoutError({ identity });
  }
  if (isNetworkError(error)) {
    return new RegisteredUploadNetworkError({ identity });
  }
  const status = errorStatus(error);
  return new RegisteredUploadProviderRejectionError({
    identity,
    uncertain: status === undefined || status >= 500,
  });
}

function classifyFinalizationFailure(
  error: unknown,
  preparation: RegisteredUploadPreparation,
): RegisteredUploadFinalizationError {
  if (error instanceof RegisteredUploadFinalizationError) return error;
  const conflict =
    error instanceof MediaAssetRepositoryError &&
    (error.code === "MEDIA_ASSET_CONFLICT" ||
      error.code === "MEDIA_ASSET_INVALID_TRANSITION");
  return new RegisteredUploadFinalizationError({
    identity: identityOf(preparation),
    status: conflict ? 409 : 502,
  });
}

const defaultProvider: RegisteredUploadProvider = {
  upload: (params, options) => getImageKitClient().files.upload(params, options),
};

export async function uploadRegisteredImage(
  input: PrepareRegisteredUploadInput,
  deps: RegisteredUploadOrchestratorDeps = {},
): Promise<FinalizedRegisteredUpload> {
  const prepare = deps.prepare ?? prepareRegisteredUpload;
  const provider = deps.provider ?? defaultProvider;
  const finalizeUploading =
    deps.finalizeUploading ?? mediaAssetRepository.finalizeUploading;
  const configOverride = deps.config;
  const resolveConfig: () => ImageKitMediaConfig =
    typeof configOverride === "function"
      ? configOverride
      : () => configOverride ?? getImageKitMediaConfig();

  let preparation: RegisteredUploadPreparation;
  try {
    preparation = await prepare(input, deps.prepareDeps);
  } catch (error) {
    throw classifyPreparationFailure(error);
  }

  let response: unknown;
  try {
    response = await provider.upload(preparation.providerParams, {
      maxRetries: 0,
    });
  } catch (error) {
    throw classifyProviderFailure(error, preparation);
  }

  let verified: VerifiedRegisteredUpload;
  try {
    verified = verifyRegisteredUploadResponse(
      response,
      preparation,
      resolveConfig(),
    );
  } catch (error) {
    if (error instanceof RegisteredUploadVerificationError) throw error;
    throw new RegisteredUploadMalformedResponseError({
      field: "fileId",
      message:
        "Media provider returned an unreadable upload response; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
      identity: identityOf(preparation),
    });
  }

  let asset: MediaAsset;
  try {
    asset = await finalizeUploading({
      fileKey: preparation.fileKey,
      fileId: verified.fileId,
      url: verified.url,
    });
  } catch (error) {
    throw classifyFinalizationFailure(error, preparation);
  }

  if (
    asset.status !== "PENDING" ||
    asset.fileKey !== preparation.fileKey ||
    asset.fileId !== verified.fileId ||
    asset.url !== verified.url
  ) {
    throw new RegisteredUploadFinalizationError({
      identity: identityOf(preparation),
      status: 409,
    });
  }

  return {
    asset,
    fileKey: asset.fileKey,
    fileName: asset.fileName,
    fileId: verified.fileId,
    imagePublicId: verified.fileId,
    url: verified.url,
    filePath: asset.filePath,
    name: verified.name,
    thumbnailUrl: verified.thumbnailUrl,
    fileType: verified.fileType,
    width: verified.width,
    height: verified.height,
    size: verified.size,
    mimeType: preparation.validatedImage.mimeType,
    format: preparation.validatedImage.format,
    destination: preparation.destination,
    folder: preparation.folder,
    status: asset.status,
    expiresAt: asset.expiresAt,
    uploadedById: asset.uploadedById,
  };
}
