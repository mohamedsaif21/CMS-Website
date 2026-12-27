/**
 * Pure folder/destination resolution (no server-only) so it can be unit-tested.
 * Root is always restricted to IMAGEKIT_ASSET_ROOT.
 */
import {
  IMAGEKIT_ASSET_ROOT,
  UPLOAD_DESTINATIONS,
  isUploadDestination,
  getUploadDestinationFolder,
  type UploadDestination,
} from "./constants";
import { MediaPolicyError } from "./errors";

export { IMAGEKIT_ASSET_ROOT, isUploadDestination, getUploadDestinationFolder };
export type { UploadDestination };

export function assertAssetRoot(rootFolder: string): string {
  const normalized = rootFolder.replace(/\/+$/, "") || "/";
  if (normalized.includes("..") || normalized.includes("\\")) {
    throw new MediaPolicyError({
      code: "MEDIA_ROOT_VIOLATION",
      message: `IMAGEKIT_ROOT_FOLDER must be within "${IMAGEKIT_ASSET_ROOT}"`,
      status: 500,
    });
  }
  if (
    normalized !== IMAGEKIT_ASSET_ROOT &&
    !normalized.startsWith(`${IMAGEKIT_ASSET_ROOT}/`)
  ) {
    throw new MediaPolicyError({
      code: "MEDIA_ROOT_VIOLATION",
      message: `IMAGEKIT_ROOT_FOLDER must be within "${IMAGEKIT_ASSET_ROOT}"`,
      status: 500,
    });
  }
  return normalized;
}

export function resolveUploadDestinationFolder(
  destination: UploadDestination,
  rootFolder: string = IMAGEKIT_ASSET_ROOT,
): string {
  if (!isUploadDestination(destination)) {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_DESTINATION",
      message: "Invalid upload destination",
    });
  }
  const normalizedRoot = assertAssetRoot(rootFolder);
  const segment = UPLOAD_DESTINATIONS[destination];
  const resolved = `${normalizedRoot}/${segment}`;
  if (resolved !== normalizedRoot && !resolved.startsWith(`${normalizedRoot}/`)) {
    throw new MediaPolicyError({
      code: "MEDIA_ROOT_VIOLATION",
      message: "Resolved media folder is outside the configured asset root",
      status: 500,
    });
  }
  return resolved;
}

export function resolveMediaFolder(
  subfolder?: string,
  rootFolder: string = IMAGEKIT_ASSET_ROOT,
): string {
  const normalizedRoot = assertAssetRoot(rootFolder);
  if (!subfolder) return normalizedRoot;

  const trimmed = subfolder.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return normalizedRoot;
  if (trimmed.includes("..") || trimmed.includes("\\")) {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      message: "Media subfolder must not contain path traversal segments",
    });
  }
  // Allow controlled segments like "_testing" (dev-only) and normal alpha segments.
  if (!/^[a-z0-9_][a-z0-9/_-]*$/i.test(trimmed)) {
    throw new MediaPolicyError({
      code: "MEDIA_INVALID_FOLDER",
      message: "Media subfolder contains invalid characters",
    });
  }

  const resolved = `${normalizedRoot}/${trimmed}`;
  if (
    resolved !== normalizedRoot &&
    !resolved.startsWith(`${normalizedRoot}/`)
  ) {
    throw new MediaPolicyError({
      code: "MEDIA_ROOT_VIOLATION",
      message: "Resolved media folder is outside the configured asset root",
      status: 500,
    });
  }
  return resolved;
}
