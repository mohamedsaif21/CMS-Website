import "server-only";

import { getImageKitClient } from "./client";
import { uploadValidatedImage as uploadValidatedImageImpl, type ImageKitUploadClient, type NormalizedUploadResult, type UploadImageInput } from "./upload-core.impl";

export type { UploadImageInput, NormalizedUploadResult, ImageKitUploadClient } from "./upload-core.impl";

export async function uploadValidatedImage(
  input: UploadImageInput,
  deps?: { client?: ImageKitUploadClient },
): Promise<NormalizedUploadResult> {
  return uploadValidatedImageImpl(input, deps?.client ?? (getImageKitClient() as unknown as ImageKitUploadClient));
}
