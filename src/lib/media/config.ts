import type { ImageKitEnv } from "./env";
import { getImageKitEnv } from "./env";

export const IMAGEKIT_ASSET_ROOT = "/clients/kavis-construction" as const;

export type ImageKitMediaConfig = {
  urlEndpoint: string;
  rootFolder: string;
  publicKey: string;
};

function assertAssetRoot(rootFolder: string): string {
  const normalized = rootFolder.replace(/\/+$/, "") || "/";
  if (
    normalized !== IMAGEKIT_ASSET_ROOT &&
    !normalized.startsWith(`${IMAGEKIT_ASSET_ROOT}/`)
  ) {
    throw new Error(
      `IMAGEKIT_ROOT_FOLDER must be within "${IMAGEKIT_ASSET_ROOT}"`,
    );
  }
  return normalized;
}

export function getImageKitMediaConfig(
  env: ImageKitEnv = getImageKitEnv(),
): ImageKitMediaConfig {
  return {
    urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
    rootFolder: assertAssetRoot(env.IMAGEKIT_ROOT_FOLDER),
    publicKey: env.IMAGEKIT_PUBLIC_KEY,
  };
}

export function resolveMediaFolder(subfolder?: string): string {
  const { rootFolder } = getImageKitMediaConfig();
  if (!subfolder) return rootFolder;

  const trimmed = subfolder.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return rootFolder;
  if (trimmed.includes("..")) {
    throw new Error("Media subfolder must not contain '..'");
  }

  const resolved = `${rootFolder}/${trimmed}`;
  const normalizedRoot = rootFolder.replace(/\/+$/, "");
  if (
    resolved !== normalizedRoot &&
    !resolved.startsWith(`${normalizedRoot}/`)
  ) {
    throw new Error("Resolved media folder is outside the configured asset root");
  }
  return resolved;
}
