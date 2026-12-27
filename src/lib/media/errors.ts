export type MediaErrorCode =
  | "MEDIA_FILE_TOO_LARGE"
  | "MEDIA_UNSUPPORTED_FORMAT"
  | "MEDIA_INVALID_DIMENSIONS"
  | "MEDIA_TOO_MANY_PIXELS"
  | "MEDIA_ANIMATED_IMAGE_NOT_ALLOWED"
  | "MEDIA_TOO_MANY_FILES"
  | "MEDIA_INVALID_DESTINATION"
  | "MEDIA_INVALID_FOLDER"
  | "MEDIA_ROOT_VIOLATION";

export class MediaError extends Error {
  readonly code: MediaErrorCode;
  readonly status: number;

  constructor(options: { code: MediaErrorCode; message: string; status?: number }) {
    super(options.message);
    this.name = "MediaError";
    this.code = options.code;
    this.status = options.status ?? 400;
  }
}

export class MediaPolicyError extends MediaError {
  constructor(options: { code: MediaErrorCode; message: string; status?: number }) {
    super(options);
    this.name = "MediaPolicyError";
  }
}

export type MediaValidationIssue = {
  field: string;
  message: string;
  code: MediaErrorCode;
};

export class MediaValidationError extends MediaError {
  readonly issues: MediaValidationIssue[];

  constructor(issues: MediaValidationIssue[], message = "Invalid media upload") {
    super({ code: issues[0]?.code ?? "MEDIA_UNSUPPORTED_FORMAT", message, status: 400 });
    this.name = "MediaValidationError";
    this.issues = issues;
  }
}
