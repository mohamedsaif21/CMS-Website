/**
 * Browser-safe media policy constants.
 * No server-only imports - safe for client and server bundles.
 */

export const IMAGEKIT_ASSET_ROOT = "/clients/kavis-construction" as const;

export const MEDIA_MAX_FILE_SIZE_BYTES = 500_000 as const;

export const MEDIA_MAX_DIMENSION_PX = 4096 as const;

export const MEDIA_MAX_TOTAL_PIXELS = 16_000_000 as const;

export const MEDIA_MAX_FILES_PER_REQUEST = 1 as const;

export const MEDIA_ALLOWED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export type AllowedImageMimeType =
  (typeof MEDIA_ALLOWED_IMAGE_MIME_TYPES)[number];

export const MEDIA_ALLOWED_IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
] as const;

export type AllowedImageExtension =
  (typeof MEDIA_ALLOWED_IMAGE_EXTENSIONS)[number];

export const MEDIA_ALLOWED_FORMATS_LABEL = "JPEG, PNG, WebP" as const;

export const MEDIA_DISALLOW_ANIMATED_IMAGES = true as const;

/**
 * Approved upload destinations (subfolders under the client asset root).
 * `_testing` is reserved for development/scripts only and must not be used by CMS uploads.
 */
export const UPLOAD_DESTINATIONS = {
  branding: "branding",
  hero: "hero",
  about: "about",
  partners: "partners",
  services: "services",
  projects: "projects",
  banners: "banners",
  blogs: "blogs",
} as const;

export type UploadDestination = keyof typeof UPLOAD_DESTINATIONS;

export const UPLOAD_DESTINATION_SEGMENTS = Object.values(
  UPLOAD_DESTINATIONS,
) as readonly string[];

export const TEST_UPLOAD_DESTINATION = "_testing" as const;

export function isUploadDestination(
  value: string,
): value is UploadDestination {
  return Object.prototype.hasOwnProperty.call(UPLOAD_DESTINATIONS, value);
}

export function getUploadDestinationFolder(
  destination: UploadDestination,
): string {
  return `${IMAGEKIT_ASSET_ROOT}/${UPLOAD_DESTINATIONS[destination]}`;
}

export function getTestUploadFolder(): string {
  return `${IMAGEKIT_ASSET_ROOT}/${TEST_UPLOAD_DESTINATION}`;
}

export function isAllowedImageMimeType(
  value: string,
): value is AllowedImageMimeType {
  return (MEDIA_ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(value);
}

export const MEDIA_POLICY = {
  maxFileSizeBytes: MEDIA_MAX_FILE_SIZE_BYTES,
  maxDimensionPx: MEDIA_MAX_DIMENSION_PX,
  maxTotalPixels: MEDIA_MAX_TOTAL_PIXELS,
  maxFilesPerRequest: MEDIA_MAX_FILES_PER_REQUEST,
  allowedMimeTypes: MEDIA_ALLOWED_IMAGE_MIME_TYPES,
  allowedExtensions: MEDIA_ALLOWED_IMAGE_EXTENSIONS,
  disallowAnimatedImages: MEDIA_DISALLOW_ANIMATED_IMAGES,
  assetRoot: IMAGEKIT_ASSET_ROOT,
} as const;
