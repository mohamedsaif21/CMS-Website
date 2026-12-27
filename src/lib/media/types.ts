export type MediaKind = "image" | "file";

export type MediaAsset = {
  fileId: string;
  url: string;
  filePath?: string;
  name?: string;
  thumbnailUrl?: string;
  fileType?: string;
  width?: number;
  height?: number;
  size?: number;
};

export type MediaUploadInput = {
  file: unknown;
  fileName: string;
  folder?: string;
  tags?: string[];
  useUniqueFileName?: boolean;
};

export type MediaUploadResult = MediaAsset & {
  kind: MediaKind;
};

export function toMediaAsset(input: {
  fileId: string;
  url: string;
  filePath?: string;
  name?: string;
  thumbnailUrl?: string;
  fileType?: string;
  width?: number;
  height?: number;
  size?: number;
}): MediaAsset {
  return {
    fileId: input.fileId,
    url: input.url,
    filePath: input.filePath,
    name: input.name,
    thumbnailUrl: input.thumbnailUrl,
    fileType: input.fileType,
    width: input.width,
    height: input.height,
    size: input.size,
  };
}
