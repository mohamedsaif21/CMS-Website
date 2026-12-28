import { randomUUID } from "node:crypto";

import {
  mediaAssetRepository,
  MediaAssetRepositoryError,
  type MediaAsset,
  type MediaAssetCreateInput,
} from "./media-asset-repository.impl";
import type { UploadDestination } from "./constants";
import { resolveUploadDestinationFolder } from "./folders";
import { validateImageUpload, type ValidatedImage, type ValidateImageInput } from "./validation-core";

export type RegisteredUploadProviderParams = {
  file: string;
  fileName: string;
  folder: string;
  useUniqueFileName: false;
  overwriteFile: false;
};

export type PrepareRegisteredUploadInput = ValidateImageInput & {
  destination: UploadDestination;
  adminUserId: string;
};

export type RegisteredUploadPreparation = {
  validatedImage: ValidatedImage;
  asset: MediaAsset;
  fileKey: string;
  fileName: string;
  folder: string;
  filePath: string;
  destination: UploadDestination;
  uploadedById: string;
  providerParams: RegisteredUploadProviderParams;
};

export type PrepareRegisteredUploadDeps = {
  validateImage?: (input: ValidateImageInput) => Promise<ValidatedImage>;
  createUploading?: (input: MediaAssetCreateInput) => Promise<MediaAsset>;
  generateFileKey?: () => string;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const EXT_BY_FORMAT: Record<ValidatedImage["format"], string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
};

function assertAdminUserId(value: unknown): asserts value is string {
  if (typeof value !== "string" || !UUID_REGEX.test(value)) {
    throw new MediaAssetRepositoryError(
      "MEDIA_ASSET_INVALID_INPUT",
      "adminUserId must be a valid authenticated administrator UUID",
    );
  }
}

export async function prepareRegisteredUpload(
  input: PrepareRegisteredUploadInput,
  deps?: PrepareRegisteredUploadDeps,
): Promise<RegisteredUploadPreparation> {
  assertAdminUserId(input.adminUserId);

  const folder = resolveUploadDestinationFolder(input.destination);
  const validateImage = deps?.validateImage ?? validateImageUpload;
  const createUploading = deps?.createUploading ?? mediaAssetRepository.createUploading;

  const validatedImage = await validateImage({
    buffer: input.buffer,
    declaredMimeType: input.declaredMimeType,
    originalName: input.originalName,
    declaredSizeBytes: input.declaredSizeBytes,
  });

  const fileKey = (deps?.generateFileKey ?? randomUUID)();
  const fileName = `${fileKey}.${EXT_BY_FORMAT[validatedImage.format]}`;
  const filePath = `${folder}/${fileName}`;

  const createInput: MediaAssetCreateInput = {
    fileKey,
    fileName,
    filePath,
    destination: input.destination,
    mimeType: validatedImage.mimeType,
    sizeBytes: validatedImage.sizeBytes,
    width: validatedImage.width,
    height: validatedImage.height,
    uploadedById: input.adminUserId,
  };

  const asset = await createUploading(createInput);

  const providerParams: RegisteredUploadProviderParams = {
    file: validatedImage.buffer.toString("base64"),
    fileName: asset.fileName,
    folder,
    useUniqueFileName: false,
    overwriteFile: false,
  };

  return {
    validatedImage,
    asset,
    fileKey: asset.fileKey,
    fileName: asset.fileName,
    folder,
    filePath: asset.filePath,
    destination: asset.destination,
    uploadedById: input.adminUserId,
    providerParams,
  };
}
