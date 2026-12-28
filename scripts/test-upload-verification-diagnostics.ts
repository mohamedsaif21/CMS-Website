import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { config as loadEnv } from "dotenv";
import { uploadRegisteredImage, verifyRegisteredUploadResponse } from "../src/lib/media/upload-orchestrator.impl";
import type { RegisteredUploadOrchestratorDeps } from "../src/lib/media/upload-orchestrator.impl";
import type { RegisteredUploadPreparation, PrepareRegisteredUploadInput } from "../src/lib/media/upload-intent.impl";
import type { ImageKitMediaConfig } from "../src/lib/media/config";
import type { ValidatedImage } from "../src/lib/media/validation-core";

loadEnv({ path: ".env.local" });

const config: ImageKitMediaConfig = {
  urlEndpoint: "https://ik.imagekit.io/saifdev",
  rootFolder: "/clients/kavis-construction",
  timeoutMs: 1_000,
} as unknown as ImageKitMediaConfig;

function makeValidatedImage(): ValidatedImage {
  const buffer = Buffer.from([137,80,78,71,13,10,26,10]);
  return { kind: "image", buffer, sizeBytes: 1234, mimeType: "image/png", width: 50, height: 25, format: "png" } as ValidatedImage;
}

function makePreparation(): { preparation: RegisteredUploadPreparation; input: PrepareRegisteredUploadInput } {
  const fileKey = randomUUID();
  const fileName = `${fileKey}.png`;
  const filePath = `/clients/kavis-construction/services/${fileName}`;
  const validatedImage = makeValidatedImage();
  const now = new Date("2026-01-01T00:00:00.000Z");
  const asset = {
    id: randomUUID(),
    fileKey,
    fileId: null,
    fileName,
    filePath,
    url: null,
    destination: "services",
    mimeType: "image/png",
    sizeBytes: validatedImage.sizeBytes,
    width: validatedImage.width,
    height: validatedImage.height,
    format: "png",
    status: "UPLOADING",
    uploadedById: randomUUID(),
    expiresAt: null,
    deleteAttempts: 0,
    lastDeleteAttemptAt: null,
    deleteError: null,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };
  const preparation = {
    validatedImage,
    asset,
    fileKey,
    fileName,
    folder: "/clients/kavis-construction/services",
    filePath,
    destination: "services",
    uploadedById: asset.uploadedById,
    providerParams: {
      file: "ZmFrZQ==",
      fileName,
      folder: "/clients/kavis-construction/services",
      useUniqueFileName: false,
      overwriteFile: false,
    },
  } as unknown as RegisteredUploadPreparation;
  const input = {
    buffer: validatedImage.buffer,
    destination: "services",
    adminUserId: asset.uploadedById,
  } as unknown as PrepareRegisteredUploadInput;
  return { preparation, input };
}

function validResponse(preparation: RegisteredUploadPreparation, overrides: Record<string, unknown> = {}) {
  const p = preparation as unknown as { fileName: string; filePath: string; validatedImage: ValidatedImage };
  return {
    fileId: "ik_file_realistic_123",
    name: p.fileName,
    filePath: p.filePath,
    url: `https://ik.imagekit.io/saifdev${p.filePath}`,
    thumbnailUrl: `https://ik.imagekit.io/saifdev/tr:n-media_thumb/${p.filePath.slice(1)}`,
    height: p.validatedImage.height,
    width: p.validatedImage.width,
    size: p.validatedImage.sizeBytes,
    fileType: "image",
    ...overrides,
  };
}

async function captureConsoleErrors<T>(fn: () => Promise<T>) {
  const logs: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { logs.push(args); };
  try {
    return { result: await fn(), logs, error: undefined as unknown };
  } catch (error) {
    return { result: undefined as T | undefined, logs, error };
  } finally {
    console.error = original;
  }
}

async function main() {
  // Case 1: identity mismatch (wrong host) emits sanitized verification diagnostic
  {
    const { preparation, input } = makePreparation();
    const p = preparation as unknown as { fileKey: string; filePath: string };
    const sensitive = [
      "https://evil.example/saifdev" + p.filePath + "?token=SECRET&signature=LEAK",
      "token=SECRET",
      "signature=LEAK",
      "imagekit_private_key_SECRET",
      "ZmFrZQ==",
      "P2002",
    ];
    const deps: RegisteredUploadOrchestratorDeps = {
      prepare: async () => preparation,
      provider: {
        async upload() {
          return validResponse(preparation, { url: "https://evil.example/saifdev" + p.filePath + "?token=SECRET&signature=LEAK" });
        },
      },
      config,
      finalizeUploading: async () => { throw new Error("finalize must not be called"); },
    };
    const { error, logs } = await captureConsoleErrors(() => uploadRegisteredImage(input, deps));
    assert.ok(error);
    const diag = logs.find((l) => l[0] === "[provider-verification-diagnostics]");
    assert.ok(diag, "expected verification diagnostic log");
    const payload = diag[1] as Record<string, unknown>;
    assert.deepEqual(Object.keys(payload).sort(), ["field", "fileKey", "kind", "stage", "uncertain"].sort());
    assert.equal(payload.kind, "identity_mismatch");
    assert.equal(payload.stage, "response_verification");
    assert.equal(payload.field, "url");
    assert.equal(payload.uncertain, true);
    assert.equal(payload.fileKey, p.fileKey);
    const serialized = JSON.stringify(logs);
    for (const s of sensitive) assert.equal(serialized.includes(s), false, `sensitive leaked: ${s}`);
    assert.equal(serialized.includes("thumbnailUrl"), false);
    console.log("PASS: identity mismatch emits sanitized verification diagnostic");
  }

  // Case 2: malformed response (missing fileId) emits sanitized verification diagnostic
  {
    const { preparation, input } = makePreparation();
    const p = preparation as unknown as { fileKey: string };
    const leaked = "https://evil.example/leak?sig=SECRET";
    const deps: RegisteredUploadOrchestratorDeps = {
      prepare: async () => preparation,
      provider: { async upload() { return { ...validResponse(preparation), fileId: undefined, url: leaked, thumbnailUrl: leaked }; } },
      config,
      finalizeUploading: async () => { throw new Error("finalize must not be called"); },
    };
    const { error, logs } = await captureConsoleErrors(() => uploadRegisteredImage(input, deps));
    assert.ok(error);
    const diag = logs.find((l) => l[0] === "[provider-verification-diagnostics]");
    assert.ok(diag);
    const payload = diag[1] as Record<string, unknown>;
    assert.equal(payload.kind, "malformed_response");
    assert.equal(payload.field, "fileId");
    assert.equal(payload.stage, "response_verification");
    assert.equal(payload.uncertain, true);
    assert.equal(payload.fileKey, p.fileKey);
    const serialized = JSON.stringify(logs);
    for (const s of [leaked, "sig=SECRET", "imagekit_private_key_SECRET", "ZmFrZQ=="]) {
      assert.equal(serialized.includes(s), false, `sensitive leaked: ${s}`);
    }
    console.log("PASS: malformed response emits sanitized verification diagnostic");
  }

  // Case 3: unreadable verification throw path logs sanitized diagnostic
  {
    const { preparation, input } = makePreparation();
    const p = preparation as unknown as { fileKey: string };
    const deps: RegisteredUploadOrchestratorDeps = {
      prepare: async () => preparation,
      provider: { async upload() { return null as unknown as Record<string, unknown>; } },
      config,
      finalizeUploading: async () => { throw new Error("finalize must not be called"); },
    };
    const { error, logs } = await captureConsoleErrors(() => uploadRegisteredImage(input, deps));
    assert.ok(error);
    const diag = logs.find((l) => l[0] === "[provider-verification-diagnostics]");
    assert.ok(diag);
    const payload = diag[1] as Record<string, unknown>;
    assert.equal(payload.kind, "malformed_response");
    assert.equal(payload.stage, "response_verification");
    assert.equal(payload.uncertain, true);
    assert.equal(payload.fileKey, p.fileKey);
    assert.equal(typeof payload.field, "string");
    console.log("PASS: unreadable response emits sanitized verification diagnostic");
  }

  // Case 4: documented ImageKit path-based thumbnail transformations accepted
  {
    const documentedPaths = [
      `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail`,
    ];
    let accepted = 0;
    for (const base of documentedPaths) {
      const { preparation, input } = makePreparation();
      const p = preparation as unknown as { fileKey: string; fileName: string; filePath: string; validatedImage: ValidatedImage };
      const response = {
        ...validResponse(preparation),
        url: `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=1798426623805`,
        thumbnailUrl: `${base}${p.filePath}`,
      };
      const verified = verifyRegisteredUploadResponse(response, preparation, config);
      assert.equal(verified.url, `https://ik.imagekit.io/saifdev${p.filePath}?updatedAt=1798426623805`);
      assert.equal(verified.thumbnailUrl, `${base}${p.filePath}`);
      assert.equal(verified.name, p.fileName);
      assert.equal(verified.filePath, p.filePath);
      assert.equal(input.destination, "services");
      accepted += 1;
    }
    console.log(`PASS: ${accepted} documented path-based thumbnail transformations accepted`);
  }

  // Case 5: thumbnail path/host/asset/transformation rejections with sanitized diagnostics
  {
    const { preparation } = makePreparation();
    const p = preparation as unknown as { fileKey: string; fileName: string; filePath: string };
    const rejectedThumbnails = [
      ["wrong host", `https://evil.example/tr:n-ik_ml_thumbnail${p.filePath}`],
      ["wrong http", `http://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}`],
      ["credentials", `https://user:pass@ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}`],
      ["wrong asset", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/clients/kavis-construction/services/other.png`],
      ["wrong folder", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/clients/kavis-construction/branding/${p.fileName}`],
      ["traversal", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath.replace("/services/", "/services/../branding/")}`],
      ["extra path segment", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/extra${p.filePath}`],
      ["arbitrary resize", `https://ik.imagekit.io/saifdev/tr:w-100,h-100${p.filePath}`],
      ["unknown named transformation", `https://ik.imagekit.io/saifdev/tr:n-admin_thumb${p.filePath}`],
      ["undocumented n-media_library_thumbnail", `https://ik.imagekit.io/saifdev/tr:n-media_library_thumbnail${p.filePath}`],
      ["undocumented n-media_thumbnail", `https://ik.imagekit.io/saifdev/tr:n-media_thumbnail${p.filePath}`],
      ["empty transformation", `https://ik.imagekit.io/saifdev/tr:${p.filePath}`],
      ["duplicate transformation segment", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail/tr:n-ik_ml_thumbnail${p.filePath}`],
      ["fragment", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}#frag`],
      ["unsupported query", `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}?token=SECRET`],
    ] as const;
    let rejected = 0;
    for (const [label, thumbnailUrl] of rejectedThumbnails) {
      const { preparation: prep, input } = makePreparation();
      const q = prep as unknown as { fileKey: string; filePath: string };
      const deps: RegisteredUploadOrchestratorDeps = {
        prepare: async () => prep,
        provider: { async upload() { return { ...validResponse(prep), thumbnailUrl }; } },
        config,
        finalizeUploading: async () => { throw new Error("finalize must not be called"); },
      };
      const { error, logs } = await captureConsoleErrors(() => uploadRegisteredImage(input, deps));
      assert.ok(error, `expected rejection: ${label}`);
      const err = error as { kind?: string; stage?: string; field?: string; uncertain?: boolean; context?: { fileKey?: string } };
      assert.equal(err.kind, "identity_mismatch", label);
      assert.equal(err.stage, "response_verification", label);
      assert.equal(err.field, "thumbnailUrl", label);
      assert.equal(err.uncertain, true, label);
      assert.equal(err.context?.fileKey, q.fileKey, label);
      const diag = logs.find((l) => l[0] === "[provider-verification-diagnostics]");
      assert.ok(diag, `expected diagnostic for ${label}`);
      const payload = diag[1] as Record<string, unknown>;
      assert.deepEqual(Object.keys(payload).sort(), ["field", "fileKey", "kind", "stage", "uncertain"].sort(), label);
      assert.equal(payload.field, "thumbnailUrl", label);
      assert.equal(payload.fileKey, q.fileKey, label);
      const serialized = JSON.stringify(logs);
      assert.equal(serialized.includes(thumbnailUrl), false, `url leaked for ${label}`);
      assert.equal(serialized.includes(p.filePath), false, `path leaked for ${label}`);
      rejected += 1;
    }
    console.log(`PASS: ${rejected} thumbnail path/host/asset/transformation rejections emit sanitized diagnostics`);
  }

  // Case 6: original URL still rejects path-based transformations
  {
    const { preparation, input } = makePreparation();
    const p = preparation as unknown as { fileKey: string; filePath: string };
    const badUrl = `https://ik.imagekit.io/saifdev/tr:n-ik_ml_thumbnail${p.filePath}`;
    const deps: RegisteredUploadOrchestratorDeps = {
      prepare: async () => preparation,
      provider: { async upload() { return { ...validResponse(preparation), url: badUrl }; } },
      config,
      finalizeUploading: async () => { throw new Error("finalize must not be called"); },
    };
    const { error, logs } = await captureConsoleErrors(() => uploadRegisteredImage(input, deps));
    assert.ok(error);
    const err = error as { kind?: string; field?: string };
    assert.equal(err.kind, "identity_mismatch");
    assert.equal(err.field, "url");
    const diag = logs.find((l) => l[0] === "[provider-verification-diagnostics]");
    assert.ok(diag);
    assert.equal((diag[1] as Record<string, unknown>).field, "url");
    assert.equal(JSON.stringify(logs).includes(badUrl), false);
    console.log("PASS: original URL rejects path-based transformation");
  }

  console.log("All verification diagnostics tests passed.");
}

main().catch((e) => { console.error(e); process.exit(1); });
