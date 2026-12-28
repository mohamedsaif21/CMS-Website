import {
  MediaError,
  MediaValidationError,
  type MediaErrorCode,
  type MediaValidationIssue,
} from "./errors";

export type RegisteredUploadFailureStage =
  | "validation"
  | "intent_creation"
  | "provider_upload"
  | "response_verification"
  | "finalization";

export type RegisteredUploadErrorKind =
  | "validation_error"
  | "database_intent_error"
  | "provider_rejection"
  | "provider_timeout"
  | "provider_network_error"
  | "malformed_response"
  | "identity_mismatch"
  | "database_finalization_error";

export type RegisteredUploadMismatchField =
  | "fileId"
  | "name"
  | "filePath"
  | "url"
  | "thumbnailUrl"
  | "size"
  | "width"
  | "height";

export type RegisteredUploadDiagnosticContext = Readonly<{
  stage: RegisteredUploadFailureStage;
  uncertain: boolean;
  fileKey?: string;
  fileName?: string;
}>;

export type RegisteredUploadAssetIdentity = {
  fileKey?: string;
  fileName?: string;
};

export type RegisteredUploadFailure = MediaError & {
  readonly kind: RegisteredUploadErrorKind;
  readonly stage: RegisteredUploadFailureStage;
  readonly context: RegisteredUploadDiagnosticContext;
  readonly uncertain: boolean;
};

export type RegisteredUploadErrorOptions = {
  kind: RegisteredUploadErrorKind;
  stage: RegisteredUploadFailureStage;
  message: string;
  code?: MediaErrorCode;
  status?: number;
  uncertain?: boolean;
  identity?: RegisteredUploadAssetIdentity;
};

function buildContext(
  stage: RegisteredUploadFailureStage,
  uncertain: boolean,
  identity?: RegisteredUploadAssetIdentity,
): RegisteredUploadDiagnosticContext {
  return Object.freeze({
    stage,
    uncertain,
    ...(identity?.fileKey ? { fileKey: identity.fileKey } : {}),
    ...(identity?.fileName ? { fileName: identity.fileName } : {}),
  });
}

export class RegisteredUploadError
  extends MediaError
  implements RegisteredUploadFailure
{
  readonly kind: RegisteredUploadErrorKind;
  readonly stage: RegisteredUploadFailureStage;
  readonly context: RegisteredUploadDiagnosticContext;
  readonly uncertain: boolean;

  constructor(options: RegisteredUploadErrorOptions) {
    super({
      code: options.code ?? "MEDIA_INVALID_FOLDER",
      message: options.message,
      status: options.status ?? 502,
    });
    this.name = "RegisteredUploadError";
    this.kind = options.kind;
    this.stage = options.stage;
    this.uncertain = options.uncertain ?? false;
    this.context = buildContext(this.stage, this.uncertain, options.identity);
  }
}

export class RegisteredUploadValidationError
  extends MediaValidationError
  implements RegisteredUploadFailure
{
  readonly kind = "validation_error" as const;
  readonly stage = "validation" as const;
  readonly context: RegisteredUploadDiagnosticContext;
  readonly uncertain = false as const;

  constructor(
    issues: MediaValidationIssue[],
    identity?: RegisteredUploadAssetIdentity,
  ) {
    super(issues, "Invalid media upload; provider was not contacted.");
    this.name = "RegisteredUploadValidationError";
    this.context = buildContext("validation", false, identity);
  }
}

export class RegisteredUploadIntentError extends RegisteredUploadError {
  constructor(options: {
    code?: MediaErrorCode;
    status?: number;
    identity?: RegisteredUploadAssetIdentity;
  } = {}) {
    super({
      kind: "database_intent_error",
      stage: "intent_creation",
      message: "Unable to register upload intent; provider was not contacted.",
      code: options.code ?? "MEDIA_INVALID_FOLDER",
      status: options.status ?? 409,
      uncertain: false,
      identity: options.identity,
    });
    this.name = "RegisteredUploadIntentError";
  }
}

export class RegisteredUploadProviderRejectionError extends RegisteredUploadError {
  constructor(options: {
    uncertain?: boolean;
    identity?: RegisteredUploadAssetIdentity;
  } = {}) {
    super({
      kind: "provider_rejection",
      stage: "provider_upload",
      message:
        "Media provider rejected the upload. If this was not confirmed, verify orphan cleanup before retrying.",
      status: 502,
      uncertain: options.uncertain ?? false,
      identity: options.identity,
    });
    this.name = "RegisteredUploadProviderRejectionError";
  }
}

export class RegisteredUploadTimeoutError extends RegisteredUploadError {
  constructor(options: {
    identity?: RegisteredUploadAssetIdentity;
  } = {}) {
    super({
      kind: "provider_timeout",
      stage: "provider_upload",
      message:
        "Media provider upload timed out; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
      status: 504,
      uncertain: true,
      identity: options.identity,
    });
    this.name = "RegisteredUploadTimeoutError";
  }
}

export class RegisteredUploadNetworkError extends RegisteredUploadError {
  constructor(options: {
    identity?: RegisteredUploadAssetIdentity;
  } = {}) {
    super({
      kind: "provider_network_error",
      stage: "provider_upload",
      message:
        "Media provider upload failed due to a connection error; outcome is unconfirmed. Do not retry without verifying orphan cleanup.",
      status: 502,
      uncertain: true,
      identity: options.identity,
    });
    this.name = "RegisteredUploadNetworkError";
  }
}

export class RegisteredUploadFinalizationError extends RegisteredUploadError {
  constructor(options: {
    code?: MediaErrorCode;
    status?: number;
    identity?: RegisteredUploadAssetIdentity;
  } = {}) {
    super({
      kind: "database_finalization_error",
      stage: "finalization",
      message:
        "Media upload finalization outcome is unconfirmed; inspect the media registry before retrying.",
      code: options.code ?? "MEDIA_INVALID_FOLDER",
      status: options.status ?? 502,
      uncertain: true,
      identity: options.identity,
    });
    this.name = "RegisteredUploadFinalizationError";
  }
}

function mediaErrorCodeForField(
  field: RegisteredUploadMismatchField,
): MediaErrorCode {
  if (field === "size") return "MEDIA_FILE_TOO_LARGE";
  if (field === "width" || field === "height") {
    return "MEDIA_INVALID_DIMENSIONS";
  }
  if (
    field === "name" ||
    field === "filePath" ||
    field === "url" ||
    field === "thumbnailUrl"
  ) {
    return "MEDIA_ROOT_VIOLATION";
  }
  return "MEDIA_INVALID_FOLDER";
}

export type RegisteredUploadVerificationErrorOptions = {
  field: RegisteredUploadMismatchField;
  kind: "malformed_response" | "identity_mismatch";
  message: string;
  identity?: RegisteredUploadAssetIdentity;
};

export class RegisteredUploadVerificationError extends RegisteredUploadError {
  readonly field: RegisteredUploadMismatchField;

  constructor(options: RegisteredUploadVerificationErrorOptions) {
    super({
      kind: options.kind,
      stage: "response_verification",
      message: options.message,
      code: mediaErrorCodeForField(options.field),
      status: 502,
      uncertain: true,
      identity: options.identity,
    });
    this.name = "RegisteredUploadVerificationError";
    this.field = options.field;
  }
}

export class RegisteredUploadMalformedResponseError extends RegisteredUploadVerificationError {
  constructor(options: Omit<RegisteredUploadVerificationErrorOptions, "kind">) {
    super({ ...options, kind: "malformed_response" });
    this.name = "RegisteredUploadMalformedResponseError";
  }
}

export class RegisteredUploadIdentityMismatchError extends RegisteredUploadVerificationError {
  constructor(options: Omit<RegisteredUploadVerificationErrorOptions, "kind">) {
    super({ ...options, kind: "identity_mismatch" });
    this.name = "RegisteredUploadIdentityMismatchError";
  }
}
