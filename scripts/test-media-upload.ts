import assert from "node:assert/strict";

import sharp from "sharp";

import { uploadValidatedImage, type ImageKitUploadClient } from "../src/lib/media/upload-core.impl";
import { MediaPolicyError, MediaValidationError } from "../src/lib/media/errors";
import { MEDIA_MAX_FILE_SIZE_BYTES } from "../src/lib/media/constants";

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

async function makePng(width = 64, height = 32): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 40, b: 60 } },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

function makeClient(response: unknown, recorder?: { calls: unknown[] }): ImageKitUploadClient {
  return {
    files: {
      upload: async (params) => {
        recorder?.calls.push(params);
        if (response instanceof Error) throw response;
        return response;
      },
    },
  };
}

async function run(): Promise<void> {
  console.log("Media upload service tests (Step 4.2.3)");
  const png = await makePng();

  await test("successful upload returns normalized metadata and maps fileId", async () => {
    const recorder = { calls: [] as unknown[] };
    const client = makeClient({
      fileId: "ik_file_123",
      url: "https://ik.imagekit.io/demo/clients/kavis-construction/hero/asset.png",
      filePath: "/clients/kavis-construction/hero/asset.png",
      name: "asset.png",
      thumbnailUrl: "https://ik.imagekit.io/demo/tr:n-ik_ml_thumbnail/clients/kavis-construction/hero/asset.png",
      fileType: "image",
      width: 64,
      height: 32,
      size: png.length,
    }, recorder);

    const out = await uploadValidatedImage({
      buffer: png,
      declaredMimeType: "image/png",
      originalName: "hero.png",
      destination: "hero",
    }, client);

    assert.equal(out.fileId, "ik_file_123");
    assert.equal(out.imagePublicId, "ik_file_123");
    assert.equal(out.url, "https://ik.imagekit.io/demo/clients/kavis-construction/hero/asset.png");
    assert.equal(out.filePath, "/clients/kavis-construction/hero/asset.png");
    assert.equal(out.destination, "hero");
    assert.equal(out.folder, "/clients/kavis-construction/hero");
    assert.equal(out.mimeType, "image/png");
    assert.equal(out.format, "png");
    assert.equal(out.width, 64);
    assert.equal(out.height, 32);
    assert.equal(out.size, png.length);

    assert.equal(recorder.calls.length, 1);
    const call = recorder.calls[0] as Record<string, unknown>;
    assert.equal(call.folder, "/clients/kavis-construction/hero");
    assert.equal(call.useUniqueFileName, false);
    assert.equal(call.overwriteFile, false);
    assert.match(String(call.fileName), /^[0-9a-f-]{36}\.png$/i);
    assert.equal(typeof call.file, "string");
    assert.ok(String(call.file).length > 10);
    assert.equal("token" in call, false);
    assert.equal("signature" in call, false);
  });

  await test("invalid destination is rejected before provider call", async () => {
    const recorder = { calls: [] as unknown[] };
    const client = makeClient({}, recorder);
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: png, destination: "admin" as never }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaPolicyError);
    assert.equal(recorder.calls.length, 0);
  });

  await test("_testing destination is rejected for production upload service", async () => {
    const recorder = { calls: [] as unknown[] };
    const client = makeClient({}, recorder);
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: png, destination: "_testing" as never }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaPolicyError);
    assert.equal(recorder.calls.length, 0);
  });

  await test("invalid image is rejected before provider call", async () => {
    const recorder = { calls: [] as unknown[] };
    const client = makeClient({}, recorder);
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: Buffer.from("not-an-image"), declaredMimeType: "image/png", destination: "blogs" }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaValidationError);
    assert.equal(recorder.calls.length, 0);
  });

  await test("oversized image is rejected before provider call", async () => {
    const recorder = { calls: [] as unknown[] };
    const client = makeClient({}, recorder);
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: Buffer.alloc(MEDIA_MAX_FILE_SIZE_BYTES + 1, 1), declaredMimeType: "image/png", destination: "hero" }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaValidationError);
    assert.equal((err as MediaValidationError).code, "MEDIA_FILE_TOO_LARGE");
    assert.equal(recorder.calls.length, 0);
  });

  await test("provider failure is sanitized", async () => {
    const err = Object.assign(new Error("Bad token privateKey=secret"), { status: 401 });
    const client = makeClient(err);
    let thrown: unknown;
    try {
      await uploadValidatedImage({ buffer: png, declaredMimeType: "image/png", destination: "services" }, client);
    } catch (e) {
      thrown = e;
    }
    assert.ok(thrown instanceof MediaPolicyError);
    assert.equal(thrown.status, 502);
    assert.equal(thrown.message.includes("secret"), false);
    assert.equal(thrown.message.includes("privateKey"), false);
  });

  await test("malformed provider response is rejected", async () => {
    const client = makeClient({ url: "https://ik.imagekit.io/demo/x.png" });
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: png, declaredMimeType: "image/png", destination: "projects" }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaPolicyError);
    assert.equal(err.status, 502);
  });

  await test("provider response outside destination folder is rejected", async () => {
    const client = makeClient({
      fileId: "ik_file_123",
      url: "https://ik.imagekit.io/demo/clients/kavis-construction/other/asset.png",
      filePath: "/clients/kavis-construction/other/asset.png",
      name: "asset.png",
      width: 64,
      height: 32,
      size: png.length,
    });
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: png, declaredMimeType: "image/png", destination: "hero" }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaPolicyError);
    assert.equal(err.code, "MEDIA_ROOT_VIOLATION");
  });

  await test("provider response with non-https URL is rejected", async () => {
    const client = makeClient({
      fileId: "ik_file_123",
      url: "http://ik.imagekit.io/demo/clients/kavis-construction/hero/asset.png",
      filePath: "/clients/kavis-construction/hero/asset.png",
      name: "asset.png",
      width: 64,
      height: 32,
      size: png.length,
    });
    let err: unknown;
    try {
      await uploadValidatedImage({ buffer: png, declaredMimeType: "image/png", destination: "hero" }, client);
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaPolicyError);
    assert.equal(err.status, 502);
  });

  console.log("All media upload service tests passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});


