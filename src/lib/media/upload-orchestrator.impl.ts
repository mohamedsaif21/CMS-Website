import { getImageKitClient } from "./client.impl";
import { getImageKitMediaConfig, type ImageKitMediaConfig } from "./config";
import { MediaPolicyError, MediaValidationError } from "./errors";
import {
  mediaAssetRepository,
  MediaAssetRepositoryError,
  type MediaAsset,
  type MediaAssetFinalizeInput,
} from "./media-asset-repository.impl";
import {
  isRecord,
  verifyRegisteredUploadResponse,
  type VerifiedRegisteredUpload,
} from "./registered-identity";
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
} from "./upload-errors";
import type { ValidatedImage } from "./validation-core";

export { verifyRegisteredUploadResponse };
export type { VerifiedRegisteredUpload } from "./registered-identity";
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
    const failure = classifyProviderFailure(error, preparation);
    const rawStatus = errorStatus(error);

    const providerStatus =
      typeof rawStatus === "number" &&
      Number.isInteger(rawStatus) &&
      rawStatus >= 100 &&
      rawStatus <= 599
        ? rawStatus
        : null;

    console.error("[provider-diagnostics]", {
      providerStatus,
      kind: failure.kind,
      stage: failure.stage,
      uncertain: failure.uncertain,
      fileKey: preparation.fileKey,
    });

    throw failure;
  }

  let verified: VerifiedRegisteredUpload;
  try {
    verified = verifyRegisteredUploadResponse(
      response,
      preparation,
      resolveConfig(),
    );
  } catch (error) {
    if (error instanceof RegisteredUploadVerificationError) {
      console.error("[provider-verification-diagnostics]", {
        kind: error.kind,
        stage: error.stage,
        field: error.field,
        uncertain: error.uncertain,
        fileKey: error.context.fileKey ?? null,
      });
      throw error;
    }
    const malformed = new RegisteredUploadMalformedResponseError({
      field: "fileId",
      message:
        "Media provider returned an unreadable upload response; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
      identity: identityOf(preparation),
    });
    console.error("[provider-verification-diagnostics]", {
      kind: malformed.kind,
      stage: malformed.stage,
      field: malformed.field,
      uncertain: malformed.uncertain,
      fileKey: malformed.context.fileKey ?? null,
    });
    throw malformed;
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
