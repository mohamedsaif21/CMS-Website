import "server-only";

export {
  acquireMediaAssetAdvisoryLock,
  mediaAssetAdvisoryLockKey,
  withMediaAssetAdvisoryLock,
  type MediaAssetAdvisoryLockClient,
} from "./media-asset-lock";
export {
  MediaAttachmentError,
  attachRegisteredMedia,
  type AttachedRegisteredMedia,
  type AttachRegisteredMediaInput,
  type MediaAttachmentErrorCode,
} from "./media-attachment-guard";
export {
  MediaReferenceVerificationError,
  verifyMediaReferences,
  type MediaReferenceCounts,
  type MediaReferenceModel,
  type MediaReferenceVerificationResult,
  type VerifyMediaReferencesInput,
} from "./media-reference-verification";
export {
  mediaAssetRepository,
  MediaAssetRepositoryError,
  type MediaAsset,
  type MediaAssetCreateInput,
  type MediaAssetFinalizeInput,
  type MediaAssetRepository,
  type MediaAssetRepositoryErrorCode,
} from "./media-asset-repository.impl";
