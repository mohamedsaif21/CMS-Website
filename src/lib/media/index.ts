import "server-only";

export { getImageKitClient, resetImageKitClient } from "./client";
export {
  getImageKitEnv,
  getImageKitPublicEnv,
  resetImageKitEnvCache,
} from "./env";
export { getImageKitMediaConfig } from "./config";
export type { ImageKitEnv } from "./env";
export type { ImageKitMediaConfig } from "./config";
export {
  assertAssetRoot,
  resolveMediaFolder,
  resolveUploadDestinationFolder,
  IMAGEKIT_ASSET_ROOT,
  isUploadDestination,
  getUploadDestinationFolder,
} from "./folders";
export type { UploadDestination } from "./folders";
export type {
  MediaAsset,
  MediaKind,
  MediaUploadInput,
  MediaUploadResult,
} from "./types";
export { toMediaAsset } from "./types";
export {
  MediaError,
  MediaPolicyError,
  MediaValidationError,
} from "./errors";
export type { MediaErrorCode, MediaValidationIssue } from "./errors";
export {
  MEDIA_MAX_FILE_SIZE_BYTES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_MAX_TOTAL_PIXELS,
  MEDIA_MAX_FILES_PER_REQUEST,
  MEDIA_ALLOWED_IMAGE_MIME_TYPES,
  MEDIA_ALLOWED_IMAGE_EXTENSIONS,
  MEDIA_ALLOWED_FORMATS_LABEL,
  MEDIA_DISALLOW_ANIMATED_IMAGES,
  UPLOAD_DESTINATIONS,
  UPLOAD_DESTINATION_SEGMENTS,
  TEST_UPLOAD_DESTINATION,
  getTestUploadFolder,
  isAllowedImageMimeType,
  MEDIA_POLICY,
} from "./constants";
export type { AllowedImageMimeType, AllowedImageExtension } from "./constants";
export { validateImageUpload, assertAcceptedImageMimeType } from "./validation";
export type { ValidatedImage, ValidateImageInput } from "./validation";
export { uploadValidatedImage } from "./upload";
export type { UploadImageInput, NormalizedUploadResult, ImageKitUploadClient } from "./upload";
