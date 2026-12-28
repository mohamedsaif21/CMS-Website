import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import type { ImageKitMediaConfig } from "../src/lib/media/config";
import { MediaPolicyError } from "../src/lib/media/errors";
import {
  parseConfiguredEndpoint,
  validateRegisteredAssetIdentity,
  verifyRegisteredUploadResponse,
  type RegisteredMediaIdentityInput,
} from "../src/lib/media/registered-identity";
import {
  RegisteredUploadIdentityMismatchError,
  RegisteredUploadMalformedResponseError,
  RegisteredUploadVerificationError,
} from "../src/lib/media/upload-errors";

const config = {
  urlEndpoint: "https://ik.imagekit.io/saifdev",
  rootFolder: "/clients/kavis-construction",
  timeoutMs: 1_000,
} as unknown as ImageKitMediaConfig;

const fileKey = randomUUID();
const fileName = `${fileKey}.png`;
const filePath = `/clients/kavis-construction/services/${fileName}`;
const base: RegisteredMediaIdentityInput = {
  fileKey,
  fileName,
  filePath,
  destination: "services",
  mimeType: "image/png",
  sizeBytes: 1234,
  width: 50,
  height: 25,
  fileId: "ik_file_realistic_123",
  url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${fileName}?updatedAt=1700000000000`,
};

function input(overrides: Partial<RegisteredMediaIdentityInput> = {}): RegisteredMediaIdentityInput {
  return { ...base, ...overrides };
}

function expectVerificationError(
  fn: () => unknown,
  ErrorClass: typeof RegisteredUploadVerificationError,
  expectedFileKey: string | null = fileKey,
): RegisteredUploadVerificationError {
  try {
    fn();
  } catch (error) {
    assert.ok(error instanceof ErrorClass, `expected ${ErrorClass.name}, got ${String(error)}`);
    assert.equal(error.context.fileKey ?? null, expectedFileKey);
    assert.equal(error.context.stage, "response_verification");
    assert.equal(typeof error.context.uncertain, "boolean");
    return error;
  }
  assert.fail(`expected ${ErrorClass.name}`);
}

const valid = validateRegisteredAssetIdentity(base, config);
assert.equal(valid.destination, "services");
assert.equal(valid.mimeType, "image/png");
assert.equal(valid.fileId, "ik_file_realistic_123");
assert.equal(valid.endpoint.origin, "https://ik.imagekit.io");
assert.equal(valid.endpoint.prefix, "/saifdev");
assert.equal(valid.endpoint.rootFolder, "/clients/kavis-construction");
assert.ok(valid.url.startsWith("https://ik.imagekit.io/saifdev/clients/kavis-construction/services/"));

const withExpected = validateRegisteredAssetIdentity(input(), config, {
  expectedFileId: "ik_file_realistic_123",
  expectedDestination: "services",
});
assert.equal(withExpected.fileId, "ik_file_realistic_123");

expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ fileKey: "not-a-uuid" }), config),
  RegisteredUploadMalformedResponseError,
  null,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ destination: "_testing" }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input(), config, { expectedDestination: "hero" }),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ mimeType: "image/gif" }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ fileName: "unexpected.png" }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ filePath: "/clients/other/services/x.png" }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ sizeBytes: 0 }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ width: 5000 }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input(), config, { expectedFileId: "ik_file_other" }),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ url: "https://evil.example/clients/kavis-construction/services/x.png" }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ url: `${valid.url}#fragment` }), config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => validateRegisteredAssetIdentity(input({ url: `${valid.url}&tr=w-100` }), config),
  RegisteredUploadIdentityMismatchError,
);

assert.throws(
  () => parseConfiguredEndpoint({ ...config, urlEndpoint: "https://user:pass@ik.imagekit.io/saifdev" } as ImageKitMediaConfig),
  MediaPolicyError,
);
assert.throws(
  () => parseConfiguredEndpoint({ ...config, urlEndpoint: "https://ik.imagekit.io/saifdev?x=1" } as ImageKitMediaConfig),
  MediaPolicyError,
);

const preparation = {
  asset: { fileId: null },
  fileKey,
  fileName,
  filePath,
  validatedImage: { sizeBytes: valid.sizeBytes, width: valid.width, height: valid.height },
};
const providerResponse = {
  fileId: valid.fileId,
  name: fileName,
  filePath,
  url: valid.url,
  size: valid.sizeBytes,
  width: valid.width,
  height: valid.height,
};
assert.deepEqual(verifyRegisteredUploadResponse(providerResponse, preparation, config), {
  fileId: valid.fileId,
  name: fileName,
  filePath,
  url: valid.url,
  thumbnailUrl: undefined,
  fileType: undefined,
  size: valid.sizeBytes,
  width: valid.width,
  height: valid.height,
});
expectVerificationError(
  () => verifyRegisteredUploadResponse({ ...providerResponse, fileId: "ik_file_other" }, { ...preparation, asset: { fileId: "ik_file_expected" } }, config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => verifyRegisteredUploadResponse({ ...providerResponse, width: 999 }, preparation, config),
  RegisteredUploadIdentityMismatchError,
);
expectVerificationError(
  () => verifyRegisteredUploadResponse(null, preparation, config),
  RegisteredUploadMalformedResponseError,
);

console.log("All registered identity helper tests passed.");
