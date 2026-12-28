import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import sharp from "sharp";

import { prisma } from "../src/lib/db";
import type { ImageKitMediaConfig } from "../src/lib/media/config";
import { getUploadDestinationFolder, type UploadDestination } from "../src/lib/media/constants";
import { MediaError } from "../src/lib/media/errors";
import {
  mediaAssetRepository,
  type MediaAsset,
  type MediaAssetFinalizeInput,
} from "../src/lib/media/media-asset-repository.impl";
import {
  prepareRegisteredUpload,
  type PrepareRegisteredUploadDeps,
  type PrepareRegisteredUploadInput,
  type RegisteredUploadPreparation,
  type RegisteredUploadProviderParams,
} from "../src/lib/media/upload-intent.impl";
import {
  RegisteredUploadIdentityMismatchError,
  RegisteredUploadMalformedResponseError,
  RegisteredUploadVerificationError,
  uploadRegisteredImage,
  type RegisteredUploadOrchestratorDeps,
} from "../src/lib/media/upload-orchestrator.impl";
import type {
  RegisteredUploadErrorKind,
  RegisteredUploadFailure,
  RegisteredUploadFailureStage,
  RegisteredUploadMismatchField,
} from "../src/lib/media/upload-errors";
import { validateImageUpload } from "../src/lib/media/validation-core";
import {
  createCleanupRegistry,
  runCleanup,
  type CleanupRegistry,
} from "./upload-orchestrator-cleanup";

const CONFIG: ImageKitMediaConfig = {
  urlEndpoint: "https://ik.imagekit.io/saifdev",
  rootFolder: "/clients/kavis-construction",
  publicKey: "test-public-key",
};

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
  return JSON.stringify({ assets, users });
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

type ResponseBuilder = (preparation: RegisteredUploadPreparation) => unknown;

type Harness = {
  deps: RegisteredUploadOrchestratorDeps;
  events: string[];
  calls: Array<{
    params: RegisteredUploadProviderParams;
    options: { maxRetries: 0 };
  }>;
  finalizeCalls: MediaAssetFinalizeInput[];
  getPreparation: () => RegisteredUploadPreparation;
  setResponse: (builder: ResponseBuilder) => void;
  setProviderError: (error: unknown) => void;
  setPrepareDeps: (deps: PrepareRegisteredUploadDeps) => void;
  setFinalizeImpl: (
    impl: (input: MediaAssetFinalizeInput) => Promise<MediaAsset>,
  ) => void;
};

let activeCleanupRegistry: CleanupRegistry | null = null;

function createHarness(
  config: ImageKitMediaConfig = CONFIG,
  registry: CleanupRegistry | null = activeCleanupRegistry,
): Harness {
  const events: string[] = [];
  const calls: Harness["calls"] = [];
  const finalizeCalls: MediaAssetFinalizeInput[] = [];
  let preparation: RegisteredUploadPreparation | null = null;
  let responseBuilder: ResponseBuilder | null = null;
  let providerError: unknown = null;
  let prepareOverride: PrepareRegisteredUploadDeps = {};
  let finalizeImpl: (
    input: MediaAssetFinalizeInput,
  ) => Promise<MediaAsset> = mediaAssetRepository.finalizeUploading;

  const deps: RegisteredUploadOrchestratorDeps = {
    prepare: async (input, prepareDeps) => {
      events.push("prepare");
      const merged: PrepareRegisteredUploadDeps = {
        ...prepareDeps,
        ...prepareOverride,
      };
      preparation = await prepareRegisteredUpload(input, {
        ...merged,
        validateImage: async (validateInput) => {
          events.push("validate");
          return (merged.validateImage ?? validateImageUpload)(validateInput);
        },
        createUploading: async (createInput) => {
          events.push("createUploading");
          const created = await (merged.createUploading ??
            mediaAssetRepository.createUploading)(createInput);
          registry?.trackAsset(created.fileKey);
          return created;
        },
      });
      return preparation;
    },
    provider: {
      upload: async (params, options) => {
        events.push("provider");
        calls.push({ params, options });
        if (providerError !== null) throw providerError;
        if (!responseBuilder || !preparation) {
          throw new Error("Mock provider response is not configured");
        }
        return responseBuilder(preparation);
      },
    },
    config,
    finalizeUploading: async (input) => {
      events.push("finalizeUploading");
      finalizeCalls.push(input);
      return finalizeImpl(input);
    },
  };

  return {
    deps,
    events,
    calls,
    finalizeCalls,
    getPreparation: () => {
      if (!preparation) throw new Error("Preparation did not run");
      return preparation;
    },
    setResponse: (builder) => {
      responseBuilder = builder;
    },
    setProviderError: (error) => {
      providerError = error;
    },
    setPrepareDeps: (prepareDeps) => {
      prepareOverride = prepareDeps;
    },
    setFinalizeImpl: (impl) => {
      finalizeImpl = impl;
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
    if (value === undefined) {
      delete response[key];
    } else {
      response[key] = value;
    }
  }
  return response;
}

async function assertUploadingPreserved(
  preparation: RegisteredUploadPreparation,
  events: string[],
  finalizeCalls: MediaAssetFinalizeInput[],
): Promise<void> {
  assert.equal(finalizeCalls.length, 0, "finalizeUploading must not be called");
  assert.deepEqual(events, [
    "prepare",
    "validate",
    "createUploading",
    "provider",
  ]);
  const persisted = await prisma.mediaAsset.findUnique({
    where: { fileKey: preparation.fileKey },
  });
  assert.equal(persisted?.status, "UPLOADING");
  assert.equal(persisted?.fileId, null);
  assert.equal(persisted?.url, null);
  assert.equal(persisted?.expiresAt, null);
}

type ExpectedFailure = {
  kind: RegisteredUploadErrorKind;
  stage: RegisteredUploadFailureStage;
  uncertain: boolean;
  fileKey?: string;
  fileName?: string;
  forbidden?: string[];
};

function assertSafeFailure(
  error: unknown,
  expected: ExpectedFailure,
): asserts error is RegisteredUploadFailure {
  assert.ok(error instanceof MediaError, "Error must extend MediaError");
  assert.equal(
    (error as Partial<RegisteredUploadFailure>).kind,
    expected.kind,
    "Failure kind mismatch",
  );
  assert.equal(
    (error as Partial<RegisteredUploadFailure>).stage,
    expected.stage,
    "Failure stage mismatch",
  );
  assert.equal(
    (error as Partial<RegisteredUploadFailure>).uncertain,
    expected.uncertain,
    "Failure uncertainty mismatch",
  );
  const context = (error as Partial<RegisteredUploadFailure>).context;
  assert.ok(context, "Safe diagnostic context is required");
  assert.equal(context.stage, expected.stage);
  assert.equal(context.uncertain, expected.uncertain);
  if (expected.fileKey) assert.equal(context.fileKey, expected.fileKey);
  if (expected.fileName) assert.equal(context.fileName, expected.fileName);

  const serialized = JSON.stringify({
    name: error.name,
    code: error.code,
    message: error.message,
    context,
  });
  for (const fragment of expected.forbidden ?? []) {
    assert.ok(
      !serialized.includes(fragment),
      `Sanitized error must not include "${fragment}"`,
    );
  }
}

async function expectFailure(
  run: () => Promise<unknown>,
  expected: ExpectedFailure,
  label?: string,
): Promise<RegisteredUploadFailure> {
  let caught: unknown;
  try {
    await run();
  } catch (error) {
    caught = error;
  }
  assert.ok(caught !== undefined, `Expected upload to fail${label ? `: ${label}` : ""}`);
  assertSafeFailure(caught, expected);
  return caught;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Do not run this test in production");
  }

  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  const allowedDatabases = new Set([
    "/kavis_recovery",
    "/kavis_media_test",
  ]);

  if (
    databaseUrl.hostname !== "localhost" ||
    !allowedDatabases.has(databaseUrl.pathname)
  ) {
    throw new Error(
      `Test database not allowed. Detected: ${databaseUrl.pathname} at ${databaseUrl.hostname}`,
    );
  }

  const registry = createCleanupRegistry();
  activeCleanupRegistry = registry;
  const beforeFingerprint = await databaseFingerprint();
  let adminId = "";

  try {
    console.log("Registered Upload Orchestrator Tests (Step 4.2.5.3.4 / 4.2.5.3.5)");

    const testUser = await prisma.user.create({
      data: {
        email: `test-${randomUUID()}@example.com`,
        name: "Upload Orchestrator Test User",
        passwordHash: "hashed-password",
        isActive: true,
      },
    });
    adminId = testUser.id;
    registry.trackUser(testUser.id);

    const makeInput = (
      buffer: Buffer,
      destination: UploadDestination = "hero",
      declaredMimeType?: string,
    ): PrepareRegisteredUploadInput => ({
      buffer,
      destination,
      adminUserId: adminId,
      ...(declaredMimeType ? { declaredMimeType } : {}),
    });

    console.log("\n--- Test 1: Successful provider upload verifies and finalizes asset ---");
    const formatCases: Array<{
      format: "png" | "jpeg" | "webp";
      ext: string;
      mimeType: string;
    }> = [
      { format: "png", ext: "png", mimeType: "image/png" },
      { format: "jpeg", ext: "jpg", mimeType: "image/jpeg" },
      { format: "webp", ext: "webp", mimeType: "image/webp" },
    ];
    for (const testCase of formatCases) {
      const buffer = await makeImage(testCase.format);
      const fileId = `ik_file_${testCase.format}_${randomUUID()}`;
      const harness = createHarness();
      harness.setResponse((preparation) => validResponse(preparation, {}, fileId));

      const result = await uploadRegisteredImage(
        makeInput(buffer, "services", testCase.mimeType),
        harness.deps,
      );

      const preparation = harness.getPreparation();
      const expectedUrl = `${CONFIG.urlEndpoint}${preparation.filePath}`;
      assert.deepEqual(harness.events, [
        "prepare",
        "validate",
        "createUploading",
        "provider",
        "finalizeUploading",
      ]);
      assert.equal(harness.calls.length, 1);
      assert.deepEqual(harness.calls[0].options, { maxRetries: 0 });
      assert.deepEqual(harness.calls[0].params, preparation.providerParams);
      assert.deepEqual(harness.finalizeCalls, [
        { fileKey: preparation.fileKey, fileId, url: expectedUrl },
      ]);

      assert.equal(result.asset.status, "PENDING");
      assert.equal(result.status, "PENDING");
      assert.equal(result.fileKey, preparation.fileKey);
      assert.equal(result.fileName, `${preparation.fileKey}.${testCase.ext}`);
      assert.equal(result.fileId, fileId);
      assert.equal(result.imagePublicId, fileId);
      assert.equal(result.url, expectedUrl);
      assert.equal(result.filePath, preparation.filePath);
      assert.equal(result.name, preparation.fileName);
      assert.equal(result.thumbnailUrl, `${expectedUrl}?tr=w-100`);
      assert.equal(result.fileType, "image");
      assert.equal(result.width, 48);
      assert.equal(result.height, 24);
      assert.equal(result.size, buffer.length);
      assert.equal(result.mimeType, testCase.mimeType);
      assert.equal(result.format, testCase.format);
      assert.equal(result.destination, "services");
      assert.equal(result.folder, getUploadDestinationFolder("services"));
      assert.equal(result.uploadedById, adminId);
      assert.ok(result.expiresAt instanceof Date);
      const expiresInHours =
        (result.expiresAt.getTime() - Date.now()) / (60 * 60 * 1000);
      assert.ok(
        expiresInHours > 23.9 && expiresInHours <= 24.01,
        `Expected ~24h expiry, got ${expiresInHours.toFixed(4)}h`,
      );

      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: result.fileKey },
      });
      assert.equal(persisted?.status, "PENDING");
      assert.equal(persisted?.fileId, fileId);
      assert.equal(persisted?.url, expectedUrl);
      assert.equal(persisted?.expiresAt?.getTime(), result.expiresAt.getTime());
    }
    console.log("PASS: PNG/JPEG/WebP uploads verify identity, ownership, metadata, expiry, and finalize atomically");

    console.log("\n--- Test 2: Identity and endpoint mismatches reject before finalization ---");
    type MismatchCase = {
      label: string;
      field: RegisteredUploadMismatchField;
      kind: "malformed_response" | "identity_mismatch";
      overrides: Record<string, unknown>;
    };
    const allowedUrlCases = [
      {
        label: "original url with numeric updatedAt",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, {
            url: `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=1798426623805`,
          }),
      },
      {
        label: "thumbnail with supported tr transformation",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, {
            thumbnailUrl: `https://ik.imagekit.io/saifdev${p.filePath}?tr=w-100,h-100,fo-auto`,
          }),
      },
      {
        label: "thumbnail with numeric updatedAt",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, {
            thumbnailUrl: `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=1798426623805`,
          }),
      },
      {
        label: "thumbnail with documented path transformation n-ik_ml_thumbnail",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, {
            thumbnailUrl: `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}`,
          }),
      },
      {
        label: "thumbnail with documented path transformation and query",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, {
            thumbnailUrl: `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}?updatedAt=1798426623805`,
          }),
      },
    ];
    for (const allowed of allowedUrlCases) {
      const harness = createHarness();
      harness.setResponse((preparation) => allowed.response(preparation));
      const result = await uploadRegisteredImage(makeInput(await makeImage("png")), harness.deps);
      const preparation = harness.getPreparation();
      assert.equal(result.status, "PENDING");
      assert.equal(result.url.includes(preparation.filePath), true);
      const stored = await prisma.mediaAsset.findUnique({ where: { fileKey: preparation.fileKey } });
      assert.equal(stored?.status, "PENDING");
    }
    console.log(`PASS: ${allowedUrlCases.length} allowed URL/thumbnail cases accepted`);

    const identityCases: MismatchCase[] = [
      { label: "missing fileId", field: "fileId", kind: "malformed_response", overrides: { fileId: undefined } },
      { label: "empty fileId", field: "fileId", kind: "malformed_response", overrides: { fileId: "" } },
      { label: "non-string fileId", field: "fileId", kind: "malformed_response", overrides: { fileId: 42 } },
      { label: "padded fileId", field: "fileId", kind: "malformed_response", overrides: { fileId: " padded " } },
      { label: "wrong name", field: "name", kind: "identity_mismatch", overrides: { name: "other.png" } },
      { label: "missing name", field: "name", kind: "malformed_response", overrides: { name: undefined } },
      {
        label: "wrong filePath folder",
        field: "filePath",
        kind: "identity_mismatch",
        overrides: { filePath: (p: RegisteredUploadPreparation) => `/clients/kavis-construction/about/${p.fileName}` },
      },
      {
        label: "wrong filePath filename",
        field: "filePath",
        kind: "identity_mismatch",
        overrides: { filePath: (p: RegisteredUploadPreparation) => `${p.folder}/${randomUUID()}.png` },
      },
      { label: "missing filePath", field: "filePath", kind: "malformed_response", overrides: { filePath: undefined } },
      { label: "http url", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `http://ik.imagekit.io/saifdev${p.filePath}` } },
      { label: "wrong url host", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://evil.example/saifdev${p.filePath}` } },
      { label: "url without endpoint prefix", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io${p.filePath}` } },
      { label: "url query injection (tr not allowed on original)", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?tr=w-10` } },
      { label: "url with credentials", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://user:pass@ik.imagekit.io/saifdev${p.filePath}` } },
      { label: "url with fragment", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}#frag` } },
      { label: "url with duplicate updatedAt", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=1&updatedAt=2` } },
      { label: "url with malformed updatedAt", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=abc` } },
      { label: "url with unknown param", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?foo=1` } },
      { label: "wrong thumbnail host", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: "https://evil.example/thumb.png" } },
      { label: "thumbnail with unknown param", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?tr=w-100&foo=1` } },
      { label: "thumbnail with malformed updatedAt", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=abc` } },
      { label: "thumbnail with fragment", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?tr=w-100#x` } },
      { label: "thumbnail with duplicate tr", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev${p.filePath}?tr=w-100&tr=w-200` } },
      { label: "thumbnail path transform with wrong host", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://evil.example/tr:n-ik_ml_thumbnail${p.filePath}` } },
      { label: "thumbnail path transform with wrong asset", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.folder}/other.png` } },
      { label: "thumbnail path transform with wrong folder", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/clients/kavis-construction/about/${p.fileName}` } },
      { label: "thumbnail path transform with traversal", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath.replace("/hero/", "/hero/../about/")}` } },
      { label: "thumbnail path transform with unknown named transformation", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-admin_full${p.filePath}` } },
      { label: "thumbnail path transform with undocumented n-media_library_thumbnail", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-media_library_thumbnail${p.filePath}` } },
      { label: "thumbnail path transform with undocumented n-media_thumbnail", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-media_thumbnail${p.filePath}` } },
      { label: "thumbnail path transform with arbitrary resize", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:w-100,h-100${p.filePath}` } },
      { label: "thumbnail path transform with empty transformation", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:${p.filePath}` } },
      { label: "thumbnail path transform with duplicate tr segments", field: "thumbnailUrl", kind: "identity_mismatch", overrides: { thumbnailUrl: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/tr:n-ik_ml_thumbnail${p.filePath}` } },
      { label: "original url with path transformation", field: "url", kind: "identity_mismatch", overrides: { url: (p: RegisteredUploadPreparation) => `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}` } },
    ];
    for (const testCase of identityCases) {
      const harness = createHarness();
      harness.setResponse((preparation) => {
        const resolved: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(testCase.overrides)) {
          resolved[key] = typeof value === "function" ? (value as (p: RegisteredUploadPreparation) => unknown)(preparation) : value;
        }
        return validResponse(preparation, resolved);
      });

      const caseBuffer = await makeImage("png");
      const caught = await expectFailure(
        () => uploadRegisteredImage(makeInput(caseBuffer), harness.deps),
        {
          kind: testCase.kind,
          stage: "response_verification",
          uncertain: true,
          forbidden: ["imagekit_private_key", "P2002", "iVBOR"],
        },
        testCase.label,
      );
      assert.ok(caught instanceof RegisteredUploadVerificationError);
      if (testCase.kind === "identity_mismatch") {
        assert.ok(caught instanceof RegisteredUploadIdentityMismatchError);
      } else {
        assert.ok(caught instanceof RegisteredUploadMalformedResponseError);
      }
      assert.equal(caught.field, testCase.field, `Expected field ${testCase.field} for: ${testCase.label}`);
      const preparation = harness.getPreparation();
      assert.equal(caught.context.fileKey, preparation.fileKey);
      assert.equal(caught.context.fileName, preparation.fileName);
      assert.equal(harness.calls.length, 1);
      await assertUploadingPreserved(preparation, harness.events, harness.finalizeCalls);
    }
    console.log(`PASS: ${identityCases.length} identity/endpoint mismatch cases rejected before finalization`);

    console.log("\n--- Test 3: Metadata mismatches reject before finalization ---");
    const metadataCases: MismatchCase[] = [
      { label: "size off by one", field: "size", kind: "identity_mismatch", overrides: { size: (p: RegisteredUploadPreparation) => p.validatedImage.sizeBytes + 1 } },
      { label: "size missing", field: "size", kind: "malformed_response", overrides: { size: undefined } },
      { label: "size as string", field: "size", kind: "malformed_response", overrides: { size: "1234" } },
      { label: "size as float", field: "size", kind: "malformed_response", overrides: { size: 12.5 } },
      { label: "width off by one", field: "width", kind: "identity_mismatch", overrides: { width: 49 } },
      { label: "width missing", field: "width", kind: "malformed_response", overrides: { width: undefined } },
      { label: "height off by one", field: "height", kind: "identity_mismatch", overrides: { height: 25 } },
      { label: "height missing", field: "height", kind: "malformed_response", overrides: { height: undefined } },
    ];
    for (const testCase of metadataCases) {
      const harness = createHarness();
      harness.setResponse((preparation) => {
        const resolved: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(testCase.overrides)) {
          resolved[key] = typeof value === "function" ? (value as (p: RegisteredUploadPreparation) => unknown)(preparation) : value;
        }
        return validResponse(preparation, resolved);
      });

      const caseBuffer = await makeImage("png");
      const caught = await expectFailure(
        () => uploadRegisteredImage(makeInput(caseBuffer), harness.deps),
        {
          kind: testCase.kind,
          stage: "response_verification",
          uncertain: true,
          forbidden: ["imagekit_private_key", "P2002", "iVBOR"],
        },
        testCase.label,
      );
      assert.ok(caught instanceof RegisteredUploadVerificationError);
      assert.equal(caught.field, testCase.field, `Expected field ${testCase.field} for: ${testCase.label}`);
      const preparation = harness.getPreparation();
      assert.equal(caught.context.fileKey, preparation.fileKey);
      assert.equal(harness.calls.length, 1);
      await assertUploadingPreserved(preparation, harness.events, harness.finalizeCalls);
    }
    console.log(`PASS: ${metadataCases.length} metadata mismatch cases rejected before finalization`);

    console.log("\n--- Test 4: Provider failure and duplicate fileId conflict preserve UPLOADING ---");
    const providerHarness = createHarness();
    providerHarness.setProviderError(
      new Error("provider leaked imagekit_private_key=secret"),
    );
    const providerBuffer = await makeImage("png");
    const providerFailure = await expectFailure(
      () => uploadRegisteredImage(makeInput(providerBuffer), providerHarness.deps),
      {
        kind: "provider_rejection",
        stage: "provider_upload",
        uncertain: true,
        forbidden: ["imagekit_private_key", "provider leaked", "P2002"],
      },
    );
    const providerPreparation = providerHarness.getPreparation();
    assert.equal(providerFailure.context.fileKey, providerPreparation.fileKey);
    assert.equal(providerFailure.context.fileName, providerPreparation.fileName);
    assert.equal(providerHarness.calls.length, 1);
    await assertUploadingPreserved(
      providerPreparation,
      providerHarness.events,
      providerHarness.finalizeCalls,
    );

    const buffer = await makeImage("png");
    const duplicateFileId = `ik_file_duplicate_${randomUUID()}`;
    const occupiedKey = randomUUID();
    const occupiedFileName = `${occupiedKey}.png`;
    const occupiedFilePath = `${getUploadDestinationFolder("hero")}/${occupiedFileName}`;
    const occupied: MediaAsset = await prisma.mediaAsset.create({
      data: {
        fileKey: occupiedKey,
        fileName: occupiedFileName,
        filePath: occupiedFilePath,
        destination: "hero",
        mimeType: "image/png",
        sizeBytes: buffer.length,
        width: 48,
        height: 24,
        status: "PENDING",
        fileId: duplicateFileId,
        url: `${CONFIG.urlEndpoint}${occupiedFilePath}`,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        uploadedById: adminId,
      },
    });
    registry.trackAsset(occupied.fileKey);

    const conflictHarness = createHarness();
    conflictHarness.setResponse((preparation) =>
      validResponse(preparation, {}, duplicateFileId),
    );
    const conflictFailure = await expectFailure(
      () => uploadRegisteredImage(makeInput(buffer), conflictHarness.deps),
      {
        kind: "database_finalization_error",
        stage: "finalization",
        uncertain: true,
        forbidden: ["media_assets_file_id_key", "Unique constraint", "P2002"],
      },
    );
    const conflictPreparation = conflictHarness.getPreparation();
    assert.equal(conflictFailure.context.fileKey, conflictPreparation.fileKey);
    assert.equal(conflictFailure.context.fileName, conflictPreparation.fileName);
    assert.equal(conflictHarness.calls.length, 1);
    assert.deepEqual(conflictHarness.events, [
      "prepare",
      "validate",
      "createUploading",
      "provider",
      "finalizeUploading",
    ]);
    assert.equal(conflictHarness.finalizeCalls.length, 1);
    const conflictRow = await prisma.mediaAsset.findUnique({
      where: { fileKey: conflictPreparation.fileKey },
    });
    assert.equal(conflictRow?.status, "UPLOADING");
    assert.equal(conflictRow?.fileId, null);
    assert.equal(conflictRow?.url, null);
    assert.equal(conflictRow?.expiresAt, null);
    console.log("PASS: Provider failures and duplicate fileId conflicts leave UPLOADING records with null expiry");

    console.log("\n--- Test 5: Validation and intent failures prevent provider contact ---");
    const pngBuffer = await makeImage("png");
    const validationCases: Array<{
      label: string;
      input: {
        buffer: Buffer;
        destination: UploadDestination;
        adminUserId?: string;
      };
    }> = [
      {
        label: "corrupt image",
        input: { buffer: Buffer.from("not-an-image"), destination: "hero" as UploadDestination },
      },
      {
        label: "invalid destination",
        input: { buffer: pngBuffer, destination: "_testing" as unknown as UploadDestination },
      },
      {
        label: "malformed admin UUID",
        input: { buffer: pngBuffer, destination: "hero" as UploadDestination, adminUserId: "not-a-uuid" },
      },
    ];
    for (const testCase of validationCases) {
      const harness = createHarness();
      const countBefore = await prisma.mediaAsset.count();
      const failure = await expectFailure(
        () =>
          uploadRegisteredImage(
            {
              buffer: testCase.input.buffer,
              destination: testCase.input.destination,
              adminUserId: testCase.input.adminUserId ?? adminId,
            },
            harness.deps,
          ),
        {
          kind: "validation_error",
          stage: "validation",
          uncertain: false,
          forbidden: ["imagekit_private_key"],
        },
      );
      assert.equal(harness.calls.length, 0, "Provider must not be contacted after validation failure");
      assert.equal(harness.finalizeCalls.length, 0);
      assert.equal(await prisma.mediaAsset.count(), countBefore);
      assert.equal(failure.context.fileKey, undefined);
    }

    const intentHarness = createHarness();
    const countBeforeIntent = await prisma.mediaAsset.count();
    await expectFailure(
      () =>
        uploadRegisteredImage(
          {
            buffer: pngBuffer,
            destination: "hero",
            adminUserId: randomUUID(),
          },
          intentHarness.deps,
        ),
      {
        kind: "database_intent_error",
        stage: "intent_creation",
        uncertain: false,
        forbidden: ["P2003", "Foreign key", "media_assets_uploaded_by_id_fkey"],
      },
    );
    assert.equal(intentHarness.calls.length, 0);
    assert.equal(intentHarness.finalizeCalls.length, 0);
    assert.equal(await prisma.mediaAsset.count(), countBeforeIntent);

    const injectedIntentHarness = createHarness();
    injectedIntentHarness.setPrepareDeps({
      createUploading: async () => {
        throw new Error("DATABASE_URL=postgres://secret");
      },
    });
    await expectFailure(
      () => uploadRegisteredImage(makeInput(pngBuffer), injectedIntentHarness.deps),
      {
        kind: "database_intent_error",
        stage: "intent_creation",
        uncertain: false,
        forbidden: ["DATABASE_URL", "postgres://secret"],
      },
    );
    assert.equal(injectedIntentHarness.calls.length, 0);
    assert.equal(injectedIntentHarness.finalizeCalls.length, 0);

    const existingIntentKey = randomUUID();
    const existingIntentFileName = `${existingIntentKey}.png`;
    const existingIntent = await mediaAssetRepository.createUploading({
      fileKey: existingIntentKey,
      fileName: existingIntentFileName,
      filePath: `${getUploadDestinationFolder("hero")}/${existingIntentFileName}`,
      destination: "hero",
      mimeType: "image/png",
      sizeBytes: pngBuffer.length,
      width: 48,
      height: 24,
      uploadedById: adminId,
    });
    registry.trackAsset(existingIntent.fileKey);
    const duplicateIntentHarness = createHarness();
    duplicateIntentHarness.setPrepareDeps({
      generateFileKey: () => existingIntentKey,
    });
    await expectFailure(
      () =>
        uploadRegisteredImage(
          makeInput(pngBuffer),
          duplicateIntentHarness.deps,
        ),
      {
        kind: "database_intent_error",
        stage: "intent_creation",
        uncertain: false,
        forbidden: ["P2002", "media_assets_file_key_key"],
      },
    );
    assert.equal(duplicateIntentHarness.calls.length, 0);
    assert.equal(duplicateIntentHarness.finalizeCalls.length, 0);
    const preservedIntent = await prisma.mediaAsset.findUnique({
      where: { fileKey: existingIntentKey },
    });
    assert.equal(preservedIntent?.status, "UPLOADING");
    assert.equal(preservedIntent?.fileId, null);
    console.log("PASS: Validation and intent creation failures prevent provider contact and preserve existing records");

    console.log("\n--- Test 6: Simulated timeouts, network failures, and provider rejections ---");
    const providerCases: Array<{
      label: string;
      error: Error;
      kind: "provider_timeout" | "provider_network_error" | "provider_rejection";
      uncertain: boolean;
      status: number;
    }> = [
      {
        label: "SDK timeout",
        error: Object.assign(
          new Error("Request timed out. imagekit_private_key=secret"),
          { name: "APIConnectionTimeoutError" },
        ),
        kind: "provider_timeout",
        uncertain: true,
        status: 504,
      },
      {
        label: "HTTP 408 timeout",
        error: Object.assign(new Error("408 Request Timeout token=secret"), {
          name: "APIError",
          status: 408,
        }),
        kind: "provider_timeout",
        uncertain: true,
        status: 504,
      },
      {
        label: "SDK connection error",
        error: Object.assign(
          new Error("Connection error. imagekit_private_key=secret"),
          { name: "APIConnectionError" },
        ),
        kind: "provider_network_error",
        uncertain: true,
        status: 502,
      },
      {
        label: "fetch failure",
        error: new TypeError(
          "fetch failed socket hang up imagekit_private_key=secret",
        ),
        kind: "provider_network_error",
        uncertain: true,
        status: 502,
      },
      {
        label: "HTTP 400 rejection",
        error: Object.assign(
          new Error("400 Invalid file imagekit_private_key=secret"),
          { name: "BadRequestError", status: 400 },
        ),
        kind: "provider_rejection",
        uncertain: false,
        status: 502,
      },
      {
        label: "HTTP 503 rejection",
        error: Object.assign(
          new Error("503 Service Unavailable imagekit_private_key=secret"),
          { name: "InternalServerError", status: 503 },
        ),
        kind: "provider_rejection",
        uncertain: true,
        status: 502,
      },
    ];
    for (const testCase of providerCases) {
      const harness = createHarness();
      harness.setProviderError(testCase.error);
      const buffer = await makeImage("png");
      const failure = await expectFailure(
        () => uploadRegisteredImage(makeInput(buffer), harness.deps),
        {
          kind: testCase.kind,
          stage: "provider_upload",
          uncertain: testCase.uncertain,
          forbidden: ["imagekit_private_key", "token=secret", "socket hang up"],
        },
      );
      assert.equal(failure.status, testCase.status);
      const preparation = harness.getPreparation();
      assert.equal(failure.context.fileKey, preparation.fileKey);
      assert.equal(failure.context.fileName, preparation.fileName);
      assert.equal(harness.calls.length, 1);
      assert.deepEqual(harness.calls[0].options, { maxRetries: 0 });
      await assertUploadingPreserved(
        preparation,
        harness.events,
        harness.finalizeCalls,
      );
    }
    console.log(`PASS: ${providerCases.length} timeout/network/rejection cases classified, sanitized, and preserved UPLOADING`);

    console.log("\n--- Test 7: Malformed provider responses reject before finalization ---");
    const malformedCases: Array<{
      label: string;
      response: unknown;
      field: RegisteredUploadMismatchField;
    }> = [
      { label: "non-object response", response: "not-json-response", field: "fileId" },
      { label: "null response", response: null, field: "fileId" },
      {
        label: "missing url",
        response: (p: RegisteredUploadPreparation) => {
          const result = validResponse(p);
          delete result.url;
          return result;
        },
        field: "url",
      },
      {
        label: "unparseable url",
        response: (p: RegisteredUploadPreparation) =>
          validResponse(p, { url: "not-a-url" }),
        field: "url",
      },
    ];
    for (const testCase of malformedCases) {
      const harness = createHarness();
      harness.setResponse(
        typeof testCase.response === "function"
          ? (testCase.response as ResponseBuilder)
          : () => testCase.response,
      );
      const buffer = await makeImage("png");
      const failure = await expectFailure(
        () => uploadRegisteredImage(makeInput(buffer), harness.deps),
        {
          kind: "malformed_response",
          stage: "response_verification",
          uncertain: true,
          forbidden: ["imagekit_private_key", "P2002", "iVBOR"],
        },
        testCase.label,
      );
      assert.ok(failure instanceof RegisteredUploadMalformedResponseError);
      assert.equal(failure.field, testCase.field);
      const preparation = harness.getPreparation();
      assert.equal(failure.context.fileKey, preparation.fileKey);
      assert.equal(harness.calls.length, 1);
      await assertUploadingPreserved(
        preparation,
        harness.events,
        harness.finalizeCalls,
      );
    }
    console.log(`PASS: ${malformedCases.length} malformed response cases classified as uncertain before finalization`);

    console.log("\n--- Test 8: Finalization failures and uncertain committed outcomes ---");
    const finalizeBuffer = await makeImage("png");
    const finalizeHarness = createHarness();
    finalizeHarness.setResponse((preparation) => validResponse(preparation));
    finalizeHarness.setFinalizeImpl(async () => {
      throw new Error("P2002 media_assets_file_id_key secret");
    });
    const finalizeFailure = await expectFailure(
      () => uploadRegisteredImage(makeInput(finalizeBuffer), finalizeHarness.deps),
      {
        kind: "database_finalization_error",
        stage: "finalization",
        uncertain: true,
        forbidden: ["P2002", "media_assets_file_id_key", "secret"],
      },
    );
    const finalizePreparation = finalizeHarness.getPreparation();
    assert.equal(finalizeFailure.context.fileKey, finalizePreparation.fileKey);
    assert.equal(finalizeHarness.calls.length, 1);
    assert.equal(finalizeHarness.finalizeCalls.length, 1);
    assert.deepEqual(finalizeHarness.events, [
      "prepare",
      "validate",
      "createUploading",
      "provider",
      "finalizeUploading",
    ]);
    const finalizeRow = await prisma.mediaAsset.findUnique({
      where: { fileKey: finalizePreparation.fileKey },
    });
    assert.equal(finalizeRow?.status, "UPLOADING");
    assert.equal(finalizeRow?.fileId, null);
    assert.equal(finalizeRow?.expiresAt, null);

    const committedFileId = `ik_file_committed_${randomUUID()}`;
    const committedHarness = createHarness();
    committedHarness.setResponse((preparation) =>
      validResponse(preparation, {}, committedFileId),
    );
    committedHarness.setFinalizeImpl(async (input) => {
      await mediaAssetRepository.finalizeUploading(input);
      throw new Error("connection lost after commit DATABASE_URL=secret");
    });
    const committedBuffer = await makeImage("png");
    const committedFailure = await expectFailure(
      () => uploadRegisteredImage(makeInput(committedBuffer), committedHarness.deps),
      {
        kind: "database_finalization_error",
        stage: "finalization",
        uncertain: true,
        forbidden: ["DATABASE_URL", "secret", "connection lost after commit"],
      },
    );
    const committedPreparation = committedHarness.getPreparation();
    assert.equal(committedFailure.context.fileKey, committedPreparation.fileKey);
    assert.equal(committedHarness.calls.length, 1);
    assert.equal(committedHarness.finalizeCalls.length, 1);
    assert.deepEqual(committedHarness.events, [
      "prepare",
      "validate",
      "createUploading",
      "provider",
      "finalizeUploading",
    ]);
    const committedRow = await prisma.mediaAsset.findUnique({
      where: { fileKey: committedPreparation.fileKey },
    });
    assert.equal(committedRow?.status, "PENDING");
    assert.equal(committedRow?.fileId, committedFileId);
    assert.equal(
      committedRow?.url,
      `${CONFIG.urlEndpoint}${committedPreparation.filePath}`,
    );
    assert.ok(committedRow?.expiresAt instanceof Date);

    const inconsistentHarness = createHarness();
    inconsistentHarness.setResponse((preparation) => validResponse(preparation));
    inconsistentHarness.setFinalizeImpl(async (input) =>
      prisma.mediaAsset.findUniqueOrThrow({ where: { fileKey: input.fileKey } }),
    );
    const inconsistentBuffer = await makeImage("png");
    const inconsistentFailure = await expectFailure(
      () => uploadRegisteredImage(makeInput(inconsistentBuffer), inconsistentHarness.deps),
      {
        kind: "database_finalization_error",
        stage: "finalization",
        uncertain: true,
      },
    );
    const inconsistentPreparation = inconsistentHarness.getPreparation();
    assert.equal(inconsistentFailure.context.fileKey, inconsistentPreparation.fileKey);
    assert.equal(inconsistentHarness.calls.length, 1);
    assert.equal(inconsistentHarness.finalizeCalls.length, 1);
    console.log("PASS: Finalization failures never return success, never assume rollback, and sanitize diagnostics");

    console.log("\nAll Registered Upload Orchestrator tests passed.");
  } finally {
    // Abrupt process termination (SIGKILL, power loss, hard timeout) cannot
    // guarantee finally-block execution; cleanup covers normally-ending runs.
    const executor = {
      deleteMediaAssetByFileKey: (fileKey: string) =>
        prisma.mediaAsset.deleteMany({ where: { fileKey } }),
      deleteUserById: (id: string) => prisma.user.delete({ where: { id } }),
      fingerprint: databaseFingerprint,
    };
    let report: Awaited<ReturnType<typeof runCleanup>>;
    try {
      report = await runCleanup(registry, executor, beforeFingerprint);
    } finally {
      await prisma.$disconnect();
    }
    if (report.ok) {
      console.log("PASS: Before/after database fingerprints match (existing records unchanged)");
    } else {
      console.error("[test-cleanup-summary]", {
        ok: false,
        attempted: report.targets.length,
        errors: report.errors.length,
        fingerprintMatches: report.fingerprintMatches,
      });
      process.exitCode = 1;
      throw new Error("Test cleanup failed or database fingerprints differ");
    }
  }
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
