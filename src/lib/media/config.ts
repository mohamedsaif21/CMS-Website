import type { ImageKitEnv } from "./env";
import { getImageKitEnv } from "./env";
import { IMAGEKIT_ASSET_ROOT } from "./constants";
import { MediaPolicyError } from "./errors";
import {
  assertAssetRoot,
  resolveMediaFolder,
  resolveUploadDestinationFolder,
} from "./folders";

export type ImageKitMediaConfig = {
  urlEndpoint: string;
  rootFolder: string;
  publicKey: string;
};

export function getImageKitMediaConfig(
  env: ImageKitEnv = getImageKitEnv(),
): ImageKitMediaConfig {
  return {
    urlEndpoint: env.IMAGEKIT_URL_ENDPOINT,
    rootFolder: assertAssetRoot(env.IMAGEKIT_ROOT_FOLDER),
    publicKey: env.IMAGEKIT_PUBLIC_KEY,
  };
}

export function getConfiguredRootFolder(): string {
  return getImageKitMediaConfig().rootFolder;
}

export {
  IMAGEKIT_ASSET_ROOT,
  MediaPolicyError,
  assertAssetRoot,
  resolveMediaFolder,
  resolveUploadDestinationFolder,
};
