import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import sharp from "sharp";
import { NextResponse } from "next/server";

import { prisma } from "../src/lib/db";
import { handleAdminImageUpload, type AdminImageUploadDeps } from "../src/app/api/admin/images/upload/handler";
import type { ImageKitMediaConfig } from "../src/lib/media/config";
import {
  mediaAssetRepository,
  type MediaAsset,
  type MediaAssetFinalizeInput,
} from "../src/lib/media/media-asset-repository.impl";
import {
  prepareRegisteredUpload,
  type PrepareRegisteredUploadDeps,
  type RegisteredUploadPreparation,
  type RegisteredUploadProviderParams,
} from "../src/lib/media/upload-intent.impl";
import type { PrepareRegisteredUploadInput } from "../src/lib/media/upload-intent";
import {
  uploadRegisteredImage as uploadRegisteredImageImpl,
  type RegisteredUploadOrchestratorDeps,
} from "../src/lib/media/upload-orchestrator.impl";
import type { FinalizedRegisteredUpload } from "../src/lib/media/upload-orchestrator";
import { validateImageUpload } from "../src/lib/media/validation-core";

const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
if (
  process.env.NODE_ENV === "production" ||
  databaseUrl.hostname !== "localhost" ||
  databaseUrl.pathname !== "/kavis_recovery"
) {
  throw new Error("Handler integration tests require NODE_ENV !== production and DATABASE_URL on localhost:/kavis_recovery");
}

const CONFIG: ImageKitMediaConfig = {
  urlEndpoint: "https://ik.imagekit.io/saifdev",
  rootFolder: "/clients/kavis-construction",
  publicKey: "test-public-key",
};

const ENDPOINT = "http://localhost/api/admin/images/upload";
const SUCCESS_EVENTS = [
  "requireApiAdmin",
  "consumeRateLimit",
  "uploadRegisteredImage",
  "prepare",
  "validateImage",
  "createUploading",
  "provider",
  "finalizeUploading",
];

const createdKeys: string[] = [];

type AuthMode = "authorized" | "unauthenticated" | "no-admin" | "forbidden";
type RateMode = "allow" | "deny";
type ResponseBuilder = (preparation: RegisteredUploadPreparation) => unknown;

type Harness = {
  deps: AdminImageUploadDeps;
  events: string[];
  rateCalls: string[];
  uploadInputs: PrepareRegisteredUploadInput[];
  providerCalls: Array<{
    params: RegisteredUploadProviderParams;
    options: { maxRetries: 0 };
  }>;
  finalizeCalls: MediaAssetFinalizeInput[];
  adminUserId: string;
  reset: () => void;
  setAuthMode: (mode: AuthMode) => void;
  setRateMode: (mode: RateMode) => void;
  setResponse: (builder: ResponseBuilder) => void;
  setProviderError: (error: unknown) => void;
  setPrepareDeps: (deps: PrepareRegisteredUploadDeps) => void;
  setFinalizeImpl: (impl: (input: MediaAssetFinalizeInput) => Promise<MediaAsset>) => void;
  setUploadOverride: (impl: ((input: PrepareRegisteredUploadInput) => Promise<FinalizedRegisteredUpload>) | null) => void;
  getPreparation: () => RegisteredUploadPreparation;
};

function createHarness(adminUserId: string): Harness {
  const events: string[] = [];
  const rateCalls: string[] = [];
  const uploadInputs: PrepareRegisteredUploadInput[] = [];
  const providerCalls: Harness["providerCalls"] = [];
  const finalizeCalls: MediaAssetFinalizeInput[] = [];
  let authMode: AuthMode = "authorized";
  let rateMode: RateMode = "allow";
  let responseBuilder: ResponseBuilder | null = null;
  let providerError: unknown = null;
  let prepareOverride: PrepareRegisteredUploadDeps = {};
  let finalizeImpl: (input: MediaAssetFinalizeInput) => Promise<MediaAsset> =
    mediaAssetRepository.finalizeUploading;
  let uploadOverride:
    | ((input: PrepareRegisteredUploadInput) => Promise<FinalizedRegisteredUpload>)
    | null = null;
  let preparation: RegisteredUploadPreparation | null = null;

  const deps: AdminImageUploadDeps = {
    requireApiAdmin: async () => {
      events.push("requireApiAdmin");
      if (authMode === "unauthenticated") {
        return {
          admin: null,
          error: NextResponse.json(
            { success: false, message: "Authentication required" },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          ),
        };
      }
      if (authMode === "no-admin") return { admin: null, error: null };
      if (authMode === "forbidden") {
        return {
          admin: null,
          error: NextResponse.json(
            { success: false, message: "Access denied" },
            { status: 403, headers: { "Cache-Control": "no-store" } },
          ),
        };
      }
      return { admin: { id: adminUserId }, error: null };
    },
    consumeRateLimit: async (id) => {
      events.push("consumeRateLimit");
      rateCalls.push(id);
      return rateMode === "deny"
        ? { allowed: false, retryAfter: 42, attempts: 11 }
        : { allowed: true, retryAfter: 0, attempts: 1 };
    },
    uploadRegisteredImage: async (input) => {
      events.push("uploadRegisteredImage");
      uploadInputs.push(input);
      if (uploadOverride) return uploadOverride(input);

      const prepareDeps: PrepareRegisteredUploadDeps = {
        ...prepareOverride,
        validateImage: async (validateInput) => {
          events.push("validateImage");
          return (prepareOverride.validateImage ?? validateImageUpload)(validateInput);
        },
        createUploading: async (createInput) => {
          events.push("createUploading");
          const asset = await (prepareOverride.createUploading ??
            mediaAssetRepository.createUploading)(createInput);
          createdKeys.push(asset.fileKey);
          return asset;
        },
      };
      const orchestratorDeps: RegisteredUploadOrchestratorDeps = {
        config: CONFIG,
        prepareDeps,
        prepare: async (prepareInput, passedDeps) => {
          events.push("prepare");
          preparation = await prepareRegisteredUpload(prepareInput, passedDeps);
          return preparation;
        },
        provider: {
          upload: async (params, options) => {
            events.push("provider");
            providerCalls.push({ params, options });
            if (providerError !== null) throw providerError;
            if (!preparation) throw new Error("Preparation did not run");
            return responseBuilder
              ? responseBuilder(preparation)
              : validResponse(preparation);
          },
        },
        finalizeUploading: async (finalizeInput) => {
          events.push("finalizeUploading");
          finalizeCalls.push(finalizeInput);
          return finalizeImpl(finalizeInput);
        },
      };
      return uploadRegisteredImageImpl(input, orchestratorDeps);
    },
  };

  return {
    deps,
    events,
    rateCalls,
    uploadInputs,
    providerCalls,
    finalizeCalls,
    adminUserId,
    reset: () => {
      events.length = 0;
      rateCalls.length = 0;
      uploadInputs.length = 0;
      providerCalls.length = 0;
      finalizeCalls.length = 0;
      authMode = "authorized";
      rateMode = "allow";
      responseBuilder = null;
      providerError = null;
      prepareOverride = {};
      finalizeImpl = mediaAssetRepository.finalizeUploading;
      uploadOverride = null;
      preparation = null;
    },
    setAuthMode: (mode) => {
      authMode = mode;
    },
    setRateMode: (mode) => {
      rateMode = mode;
    },
    setResponse: (builder) => {
      responseBuilder = builder;
    },
    setProviderError: (error) => {
      providerError = error;
    },
    setPrepareDeps: (deps) => {
      prepareOverride = deps;
    },
    setFinalizeImpl: (impl) => {
      finalizeImpl = impl;
    },
    setUploadOverride: (impl) => {
      uploadOverride = impl;
    },
    getPreparation: () => {
      if (!preparation) throw new Error("Preparation did not run");
      return preparation;
    },
  };
}

function validResponse(
  preparation: RegisteredUploadPreparation,
  overrides: Record<string, unknown> = {},
  fileId = `ik_file_${randomUUID()}`,
): Record<string, unknown> {
  const url = `${CONFIG.urlEndpoint}${preparation.filePath}`;
  const response: Record<string, unknown> = {
    fileId,
    name: preparation.fileName,
    filePath: preparation.filePath,
    url,
    thumbnailUrl: `${url}?tr=w-100`,
    fileType: "image",
    size: preparation.validatedImage.sizeBytes,
    width: preparation.validatedImage.width,
    height: preparation.validatedImage.height,
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) delete response[key];
    else response[key] = value;
  }
  return response;
}

function multipart(
  parts: Array<{ name: string; filename?: string; contentType?: string; value: string | Buffer }>,
  boundary = "----boundary123",
): { body: Buffer; contentType: string } {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    const disp = part.filename
      ? `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n`
      : `Content-Disposition: form-data; name="${part.name}"\r\n`;
    chunks.push(Buffer.from(disp));
    if (part.contentType) chunks.push(Buffer.from(`Content-Type: ${part.contentType}\r\n`));
    chunks.push(Buffer.from("\r\n"));
    chunks.push(Buffer.isBuffer(part.value) ? part.value : Buffer.from(part.value));
    chunks.push(Buffer.from("\r\n"));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

function makePng(buffer?: Buffer): { body: Buffer; contentType: string } {
  return multipart([
    { name: "destination", value: "hero" },
    { name: "file", filename: "a.png", contentType: "image/png", value: buffer ?? PNG },
  ]);
}

async function makeImage(
  format: "png" | "jpeg" | "webp",
  width = 48,
  height = 24,
): Promise<Buffer> {
  const image = sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 40, b: 60 } },
  });
  if (format === "png") return image.png({ compressionLevel: 9 }).toBuffer();
  if (format === "jpeg") return image.jpeg({ quality: 80 }).toBuffer();
  return image.webp({ quality: 80 }).toBuffer();
}

async function databaseCounts() {
  const [mediaAssets, users, loginRateLimits] = await Promise.all([
    prisma.mediaAsset.count(),
    prisma.user.count(),
    prisma.loginRateLimit.count(),
  ]);
  return { mediaAssets, users, loginRateLimits };
}

async function databaseFingerprint(): Promise<string> {
  const assets = await prisma.mediaAsset.findMany({
    orderBy: { id: "asc" },
    select: {
      id: true,
      fileKey: true,
      fileId: true,
      fileName: true,
      filePath: true,
      url: true,
      destination: true,
      mimeType: true,
      sizeBytes: true,
      width: true,
      height: true,
      status: true,
      uploadedById: true,
      expiresAt: true,
      deleteAttempts: true,
      lastDeleteAttemptAt: true,
      deletionClaimId: true,
      deletionClaimedAt: true,
      createdAt: true,
      updatedAt: true,
      deletedAt: true,
    },
  });
  const users = await prisma.user.findMany({
    orderBy: { id: "asc" },
    select: { id: true, email: true, name: true, isActive: true },
  });
  const rateLimits = await prisma.loginRateLimit.findMany({
    orderBy: { id: "asc" },
    select: { id: true, key: true, failedAttempts: true, windowStart: true, blockedUntil: true },
  });
  return JSON.stringify({ assets, users, rateLimits });
}

async function assertSanitizedError(
  res: NextResponse,
  expected: { status: number; code?: string; message?: string; forbidden?: string[] },
): Promise<Record<string, unknown>> {
  assert.equal(res.status, expected.status);
  assert.equal(res.headers.get("Cache-Control"), "no-store");
  const json = (await res.json()) as Record<string, unknown>;
  assert.equal(json.success, false);
  if (expected.code !== undefined) assert.equal(json.code, expected.code);
  if (expected.message !== undefined) assert.equal(json.message, expected.message);
  assert.equal(typeof json.message, "string");
  const serialized = JSON.stringify(json);
  for (const fragment of expected.forbidden ?? []) {
    assert.ok(!serialized.includes(fragment), `Sanitized API error must not include "${fragment}"`);
  }
  return json;
}

async function runTest(name: string, fn: () => Promise<void> | void, harness: Harness): Promise<void> {
  harness.reset();
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    console.error(`Events: ${JSON.stringify(harness.events)}`);
    console.error(`Provider calls: ${harness.providerCalls.length}`);
    throw error;
  }
}

let PNG: Buffer;

async function main(): Promise<void> {
  console.log("Admin image upload handler integration tests (Step 4.2.4 / 4.2.5.3.6)");
  PNG = await makeImage("png");
  const beforeCounts = await databaseCounts();
  const beforeFingerprint = await databaseFingerprint();
  const adminId = randomUUID();

  await prisma.user.create({
    data: {
      id: adminId,
      name: "Handler Test Admin",
      email: `test-handler-${adminId}@example.com`,
      passwordHash: "$2a$10$invalidtestpasswordhashinvalidtestpasswordhashinvalidte",
      isActive: true,
    },
  });

  try {
    const harness = createHarness(adminId);

    await runTest("rejects unauthenticated request before any other operation", async () => {
      harness.setAuthMode("unauthenticated");
      const req = new Request(ENDPOINT, { method: "POST", body: PNG as unknown as BodyInit });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 401, message: "Authentication required" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.rateCalls.length, 0);
      assert.equal(harness.uploadInputs.length, 0);
      assert.equal(harness.providerCalls.length, 0);
      harness.setAuthMode("authorized");
    }, harness);

    await runTest("rejects missing admin object without auth error response", async () => {
      harness.setAuthMode("no-admin");
      const req = new Request(ENDPOINT, { method: "POST", body: PNG as unknown as BodyInit });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 401, code: "UNAUTHORIZED" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.providerCalls.length, 0);
      harness.setAuthMode("authorized");
    }, harness);

    await runTest("returns server authorization error without rate limit or provider contact", async () => {
      harness.setAuthMode("forbidden");
      const req = new Request(ENDPOINT, { method: "POST", body: PNG as unknown as BodyInit });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 403, message: "Access denied" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.rateCalls.length, 0);
      assert.equal(harness.providerCalls.length, 0);
      harness.setAuthMode("authorized");
    }, harness);

    await runTest("rejects invalid origin before rate limit and provider", async () => {
      const { body, contentType } = makePng();
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": contentType, origin: "https://evil.example" },
        body: body as unknown as BodyInit,
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 403, code: "INVALID_ORIGIN" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.rateCalls.length, 0);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("rejects oversized content-length before body read, rate limit, and provider", async () => {
      const { body, contentType } = makePng();
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": contentType, "content-length": "700000" },
        body: body as unknown as BodyInit,
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 413, code: "REQUEST_TOO_LARGE" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.rateCalls.length, 0);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("rejects non-multipart content type before rate limit and provider", async () => {
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 415, code: "UNSUPPORTED_MEDIA_TYPE" });
      assert.deepEqual(harness.events, ["requireApiAdmin"]);
      assert.equal(harness.rateCalls.length, 0);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("enforces rate limit with authenticated admin UUID and zero provider calls", async () => {
      harness.setRateMode("deny");
      const { contentType } = makePng();
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": contentType },
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 429, code: "RATE_LIMITED" });
      assert.equal(res.headers.get("Retry-After"), "42");
      assert.deepEqual(harness.events, ["requireApiAdmin", "consumeRateLimit"]);
      assert.deepEqual(harness.rateCalls, [adminId]);
      assert.equal(harness.uploadInputs.length, 0);
      assert.equal(harness.providerCalls.length, 0);
      harness.setRateMode("allow");
    }, harness);

    await runTest("rejects unexpected field and duplicate file before orchestration", async () => {
      const bad = multipart([
        { name: "destination", value: "hero" },
        { name: "file", filename: "a.png", contentType: "image/png", value: PNG },
        { name: "oops", value: "x" },
      ]);
      let res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": bad.contentType }, body: bad.body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, { status: 400, code: "UNEXPECTED_FIELD" });
      assert.deepEqual(harness.events, ["requireApiAdmin", "consumeRateLimit"]);

      const dup = multipart([
        { name: "destination", value: "hero" },
        { name: "file", filename: "a.png", contentType: "image/png", value: PNG },
        { name: "file", filename: "b.png", contentType: "image/png", value: PNG },
      ]);
      res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": dup.contentType }, body: dup.body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, { status: 400, code: "TOO_MANY_FILES" });
      assert.deepEqual(harness.uploadInputs, []);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("rejects invalid destination before orchestration and provider", async () => {
      const { body, contentType } = multipart([
        { name: "destination", value: "_testing" },
        { name: "file", filename: "a.png", contentType: "image/png", value: PNG },
      ]);
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, { status: 400, code: "INVALID_DESTINATION" });
      assert.deepEqual(harness.events, ["requireApiAdmin", "consumeRateLimit"]);
      assert.equal(harness.uploadInputs.length, 0);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("bounded body read rejects oversized payload with zero provider calls", async () => {
      const big = Buffer.alloc(600_001, 1);
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=----boundary123" },
        body: big as unknown as BodyInit,
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      await assertSanitizedError(res, { status: 413, code: "REQUEST_TOO_LARGE" });
      assert.equal(harness.uploadInputs.length, 0);
      assert.equal(harness.providerCalls.length, 0);
    }, harness);

    await runTest("successful upload propagates server admin UUID and preserves 201 response contract", async () => {
      const { body, contentType } = makePng();
      const countBefore = await prisma.mediaAsset.count({ where: { uploadedById: adminId } });
      const req = new Request(ENDPOINT, {
        method: "POST",
        headers: {
          "content-type": contentType,
          origin: "http://localhost",
          "x-admin-user-id": randomUUID(),
        },
        body: body as unknown as BodyInit,
      });
      const res = await handleAdminImageUpload(req, harness.deps);
      assert.equal(res.status, 201);
      assert.equal(res.headers.get("Cache-Control"), "no-store");
      const json = (await res.json()) as { success: boolean; data: Record<string, unknown> };
      assert.equal(json.success, true);
      assert.deepEqual(Object.keys(json.data).sort(), [
        "destination",
        "fileId",
        "filePath",
        "folder",
        "format",
        "height",
        "imagePublicId",
        "mimeType",
        "name",
        "size",
        "url",
        "width",
      ]);
      assert.deepEqual(harness.events, SUCCESS_EVENTS);
      assert.deepEqual(harness.rateCalls, [adminId]);
      assert.equal(harness.uploadInputs.length, 1);
      assert.equal(harness.uploadInputs[0].adminUserId, adminId);
      assert.equal(harness.uploadInputs[0].destination, "hero");
      assert.equal(harness.uploadInputs[0].declaredMimeType, "image/png");
      assert.equal(harness.uploadInputs[0].originalName, "a.png");
      assert.equal(harness.providerCalls.length, 1);
      assert.deepEqual(harness.providerCalls[0].options, { maxRetries: 0 });
      assert.equal(harness.finalizeCalls.length, 1);

      const preparation = harness.getPreparation();
      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: preparation.fileKey },
      });
      assert.equal(persisted?.status, "PENDING");
      assert.equal(persisted?.uploadedById, adminId);
      assert.equal(persisted?.fileId, json.data.fileId);
      assert.equal(persisted?.url, json.data.url);
      assert.ok(persisted?.expiresAt instanceof Date);
      assert.equal(await prisma.mediaAsset.count({ where: { uploadedById: adminId } }), countBefore + 1);
    }, harness);

    await runTest("validation failure returns sanitized 400 and makes zero provider calls", async () => {
      const { body, contentType } = makePng(Buffer.from("not-an-image"));
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      const json = await assertSanitizedError(res, {
        status: 400,
        code: "MEDIA_UNSUPPORTED_FORMAT",
        forbidden: ["not-an-image", "imagekit_private_key"],
      });
      assert.ok(Array.isArray(json.issues));
      assert.deepEqual(harness.events, [
        "requireApiAdmin",
        "consumeRateLimit",
        "uploadRegisteredImage",
        "prepare",
        "validateImage",
      ]);
      assert.equal(harness.providerCalls.length, 0);
      assert.equal(harness.finalizeCalls.length, 0);
    }, harness);

    await runTest("intent creation failure returns sanitized 502 and makes zero provider calls", async () => {
      harness.setPrepareDeps({
        createUploading: async () => {
          throw new Error("DATABASE_URL=postgres://secret P2002 media_assets_file_key_key");
        },
      });
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_INTENT_FAILED",
        forbidden: ["DATABASE_URL", "postgres://secret", "P2002", "media_assets_file_key_key"],
      });
      assert.equal(harness.providerCalls.length, 0);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setPrepareDeps({});
    }, harness);

    await runTest("provider timeout maps to 504 with sanitized diagnostic and preserved UPLOADING", async () => {
      harness.setProviderError(
        Object.assign(new Error("Request timed out imagekit_private_key=secret"), {
          name: "APIConnectionTimeoutError",
        }),
      );
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 504,
        code: "UPLOAD_PROVIDER_TIMEOUT",
        forbidden: ["imagekit_private_key", "secret", "Request timed out"],
      });
      const preparation = harness.getPreparation();
      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: preparation.fileKey },
      });
      assert.equal(persisted?.status, "UPLOADING");
      assert.equal(persisted?.fileId, null);
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setProviderError(null);
    }, harness);

    await runTest("provider network error maps to 502 with sanitized diagnostic", async () => {
      harness.setProviderError(new TypeError("fetch failed socket hang up imagekit_private_key=secret"));
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_PROVIDER_NETWORK_ERROR",
        forbidden: ["fetch failed", "socket hang up", "imagekit_private_key"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setProviderError(null);
    }, harness);

    await runTest("provider rejection maps to 502 with sanitized diagnostic", async () => {
      harness.setProviderError(
        Object.assign(new Error("400 Invalid file imagekit_private_key=secret"), {
          name: "BadRequestError",
          status: 400,
        }),
      );
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_PROVIDER_REJECTED",
        forbidden: ["400 Invalid file", "imagekit_private_key", "secret"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setProviderError(null);
    }, harness);

    await runTest("malformed provider response maps to 502 without finalization", async () => {
      harness.setResponse(() => "not-json-response");
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_RESPONSE_INVALID",
        forbidden: ["not-json-response", "imagekit_private_key"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setResponse(() => validResponse(harness.getPreparation()));
    }, harness);

    await runTest("identity mismatch maps to 502 without finalization", async () => {
      harness.setResponse((preparation) =>
        validResponse(preparation, { name: "other.png", url: "https://evil.example/other.png" }),
      );
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_IDENTITY_MISMATCH",
        forbidden: ["evil.example", "other.png"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 0);
      harness.setResponse(() => validResponse(harness.getPreparation()));
    }, harness);

    await runTest("finalization failure returns sanitized 502 without returning success", async () => {
      harness.setFinalizeImpl(async () => {
        throw new Error("P2002 media_assets_file_id_key DATABASE_URL=secret");
      });
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_FINALIZATION_FAILED",
        forbidden: ["P2002", "media_assets_file_id_key", "DATABASE_URL", "secret"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 1);
      const preparation = harness.getPreparation();
      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: preparation.fileKey },
      });
      assert.equal(persisted?.status, "UPLOADING");
      harness.setFinalizeImpl(mediaAssetRepository.finalizeUploading);
    }, harness);

    await runTest("confirmed commit with failed acknowledgement returns failure without rollback", async () => {
      harness.setFinalizeImpl(async (input) => {
        await mediaAssetRepository.finalizeUploading(input);
        throw new Error("connection lost after commit DATABASE_URL=secret");
      });
      const { body, contentType } = makePng();
      const res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, {
        status: 502,
        code: "UPLOAD_FINALIZATION_FAILED",
        forbidden: ["connection lost after commit", "DATABASE_URL", "secret"],
      });
      assert.equal(harness.providerCalls.length, 1);
      assert.equal(harness.finalizeCalls.length, 1);
      const preparation = harness.getPreparation();
      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: preparation.fileKey },
      });
      assert.equal(persisted?.status, "PENDING");
      assert.ok(persisted?.expiresAt instanceof Date);
      harness.setFinalizeImpl(mediaAssetRepository.finalizeUploading);
    }, harness);

    await runTest("handler never returns success without confirmed PENDING and matching admin identity", async () => {
      const uploader = (status: "UPLOADING" | "PENDING", uploadedById: string) =>
        async (input: PrepareRegisteredUploadInput): Promise<FinalizedRegisteredUpload> => {
          const preparation = await prepareRegisteredUpload(input);
          createdKeys.push(preparation.fileKey);
          return {
            asset: { ...preparation.asset, status, fileId: "ik_guard", url: `${CONFIG.urlEndpoint}${preparation.filePath}` },
            fileKey: preparation.fileKey,
            fileName: preparation.fileName,
            fileId: "ik_guard",
            imagePublicId: "ik_guard",
            url: `${CONFIG.urlEndpoint}${preparation.filePath}`,
            filePath: preparation.filePath,
            name: preparation.fileName,
            width: preparation.validatedImage.width,
            height: preparation.validatedImage.height,
            size: preparation.validatedImage.sizeBytes,
            mimeType: preparation.validatedImage.mimeType,
            format: preparation.validatedImage.format,
            destination: input.destination,
            folder: preparation.folder,
            status,
            expiresAt: null,
            uploadedById,
          };
        };

      const guardForm = makePng();
      harness.setUploadOverride(uploader("UPLOADING", adminId));
      let res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": guardForm.contentType }, body: guardForm.body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, { status: 502, code: "UPLOAD_FINALIZATION_FAILED" });
      assert.equal(harness.providerCalls.length, 0);

      harness.setUploadOverride(uploader("PENDING", randomUUID()));
      res = await handleAdminImageUpload(
        new Request(ENDPOINT, { method: "POST", headers: { "content-type": guardForm.contentType }, body: guardForm.body as unknown as BodyInit }),
        harness.deps,
      );
      await assertSanitizedError(res, { status: 502, code: "UPLOAD_FINALIZATION_FAILED" });
      assert.equal(harness.providerCalls.length, 0);
      harness.setUploadOverride(null);
    }, harness);

    await runTest("accepts valid PNG, JPEG, and WebP uploads through registered orchestrator", async () => {
      for (const format of ["png", "jpeg", "webp"] as const) {
        const buffer = await makeImage(format);
        const { body, contentType } = multipart([
          { name: "destination", value: "hero" },
          { name: "file", filename: `a.${format === "jpeg" ? "jpg" : format}`, contentType: `image/${format}`, value: buffer },
        ]);
        const res = await handleAdminImageUpload(
          new Request(ENDPOINT, { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }),
          harness.deps,
        );
        assert.equal(res.status, 201, `${format} upload must succeed`);
        const json = (await res.json()) as { success: boolean; data: { mimeType: string; format: string } };
        assert.equal(json.success, true);
        assert.equal(json.data.format, format);
        const persisted = await prisma.mediaAsset.findUnique({
          where: { fileKey: harness.getPreparation().fileKey },
        });
        assert.equal(persisted?.status, "PENDING");
        assert.equal(persisted?.uploadedById, adminId);
      }
      assert.equal(harness.providerCalls.length, 3);
      assert.equal(harness.finalizeCalls.length, 3);
    }, harness);

    console.log("All admin image upload handler integration tests passed.");
  } finally {
    for (const fileKey of createdKeys) {
      await prisma.mediaAsset.deleteMany({ where: { fileKey } }).catch(() => {});
    }
    await prisma.mediaAsset.deleteMany({ where: { uploadedById: adminId } }).catch(() => {});
    await prisma.user.delete({ where: { id: adminId } }).catch(() => {});
    const afterCounts = await databaseCounts();
    const afterFingerprint = await databaseFingerprint();
    assert.deepEqual(afterCounts, beforeCounts, "Recovery database table counts changed");
    assert.equal(afterFingerprint, beforeFingerprint, "Recovery database existing records changed");
    console.log("PASS: Recovery database table counts and existing records preserved", afterCounts);
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("TEST FAILED:", error);
  process.exitCode = 1;
});
