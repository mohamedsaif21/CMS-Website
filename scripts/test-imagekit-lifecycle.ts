/**
 * Reusable ImageKit SDK lifecycle verification script (read/write TEMPORARY only).
 *
 * Uses existing server-side media configuration (env/config) and @imagekit/nodejs.
 * - Uploads a generated PNG (<500k) ONLY under /clients/kavis-construction/_testing
 * - Verifies fileId, URL, dimensions, size, metadata, CDN delivery, transformation
 * - Deletes ONLY the exact created asset (by fileId) and verifies cleanup
 * - Never touches PostgreSQL or existing assets
 *
 * Run: npx tsx scripts/test-imagekit-lifecycle.ts
 */
import "dotenv/config";

import { randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";

import ImageKit from "@imagekit/nodejs";

import { getImageKitMediaConfig, resolveMediaFolder } from "../src/lib/media/config";
import { getImageKitEnv } from "../src/lib/media/env";

const TEST_SUBFOLDER = "_testing";
const MAX_TEST_BYTES = 500_000;
const ALLOWED_TEST_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function log(step: string, ok: boolean, detail?: string): void {
  const suffix = detail ? ` - ${detail}` : "";
  console.log(`${ok ? "PASS" : "FAIL"}: ${step}${suffix}`);
}

/** Generate a small valid PNG (solid color) under MAX_TEST_BYTES. */
function generateTestPng(width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks: Buffer[] = [signature];

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();

  const crc32 = (buf: Buffer): number => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };

  const chunk = (type: string, data: Buffer): void => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    chunks.push(len, typeBuf, data, crc);
  };

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  chunk("IHDR", ihdr);

  // Raw scanlines: filter byte + RGB per pixel
  const row = Buffer.alloc(1 + width * 3);
  row[0] = 0; // filter none
  for (let x = 0; x < width; x++) {
    // deterministic muted teal/gray so it's a real image
    row[1 + x * 3] = 46;
    row[1 + x * 3 + 1] = 92;
    row[1 + x * 3 + 2] = 110;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  chunk("IDAT", deflateSync(raw));
  chunk("IEND", Buffer.alloc(0));

  return Buffer.concat(chunks);
}

async function fetchHeadOrGet(url: string): Promise<Response> {
  return fetch(url, { method: "GET", redirect: "follow" });
}

async function main(): Promise<void> {
  const env = getImageKitEnv();
  const config = getImageKitMediaConfig(env);
  const testFolder = resolveMediaFolder(TEST_SUBFOLDER);

  assert(
    testFolder === `${config.rootFolder}/${TEST_SUBFOLDER}`,
    `Test folder must resolve to ${config.rootFolder}/${TEST_SUBFOLDER}`,
  );
  assert(
    testFolder.startsWith(`${config.rootFolder}/`),
    "Test folder must be inside the configured asset root",
  );
  log("Scoped test folder resolved", true, testFolder);

  const runId = randomUUID();
  const fileName = `ik-lifecycle-${runId}.png`;
  const png = generateTestPng(64, 32);

  assert(png.length > 0 && png.length < MAX_TEST_BYTES, "Generated image must be < 500000 bytes");
  assert(ALLOWED_TEST_TYPES.has("image/png"), "Test image type must be allowed");
  log("Generated temporary PNG", true, `${png.length} bytes, 64x32`);

  const client = new ImageKit({ privateKey: env.IMAGEKIT_PRIVATE_KEY });

  let createdFileId: string | null = null;
  let createdFilePath: string | null = null;
  const failures: string[] = [];

  try {
    // UPLOAD (temporary, isolated folder only)
    const uploaded = await client.files.upload({
      file: png.toString("base64"),
      fileName,
      folder: testFolder,
      useUniqueFileName: false,
      tags: ["sdk-lifecycle-test", `run-${runId}`],
    });

    createdFileId = uploaded.fileId ?? null;
    createdFilePath = uploaded.filePath ?? null;

    assert(typeof uploaded.fileId === "string" && uploaded.fileId.length > 0, "Upload must return fileId");
    assert(typeof uploaded.url === "string" && uploaded.url.startsWith("https://"), "Upload must return delivery URL");
    assert(uploaded.width === 64, `Expected width 64, got ${String(uploaded.width)}`);
    assert(uploaded.height === 32, `Expected height 32, got ${String(uploaded.height)}`);
    assert(typeof uploaded.size === "number" && uploaded.size > 0 && uploaded.size < MAX_TEST_BYTES, "Upload must return valid size < 500000");
    assert(
      typeof uploaded.filePath === "string" && uploaded.filePath.startsWith(`${testFolder}/`),
      "Uploaded filePath must be inside the test folder",
    );
    log("Upload succeeded (isolated folder)", true, `fileId=${uploaded.fileId}`);
    log("Verified upload response fields", true, "url/size/dimensions/path");

    // METADATA / FILE DETAILS (management API)
    const details = await client.files.get(uploaded.fileId);
    assert(details.fileId === uploaded.fileId, "Details fileId must match uploaded fileId");
    assert(details.url === uploaded.url || typeof details.url === "string", "Details must include URL");
    assert(details.width === 64 && details.height === 32, "Details dimensions must match");
    assert(details.size === uploaded.size, "Details size must match upload size");
    assert(
      typeof details.filePath === "string" && details.filePath.startsWith(`${testFolder}/`),
      "Details filePath must remain inside test folder",
    );
    log("Metadata/file details retrieved", true, "fileId/url/dimensions/size verified");

    // BROWSER-ACCESSIBLE CDN DELIVERY
    const delivery = await fetchHeadOrGet(uploaded.url);
    assert(delivery.status === 200, `CDN delivery expected 200, got ${delivery.status}`);
    const contentType = (delivery.headers.get("content-type") ?? "").toLowerCase();
    assert(contentType.startsWith("image/"), `CDN content-type must be image/*, got ${contentType || "missing"}`);
    const body = Buffer.from(await delivery.arrayBuffer());
    assert(body.length > 0, "CDN response body must not be empty");
    log("CDN delivery accessible", true, `status=200 content-type=${contentType}`);

    // OPTIMIZED IMAGE TRANSFORMATION
    const transformedUrl = `${uploaded.url}?tr=w-20,h-10,q-60,f-webp`;
    const transformed = await fetchHeadOrGet(transformedUrl);
    assert(transformed.status === 200, `Transformed delivery expected 200, got ${transformed.status}`);
    const transformedType = (transformed.headers.get("content-type") ?? "").toLowerCase();
    // ImageKit may return webp when f-webp requested; accept image/* but prefer webp
    assert(transformedType.startsWith("image/"), `Transformed content-type must be image/*, got ${transformedType || "missing"}`);
    const transformedBody = Buffer.from(await transformed.arrayBuffer());
    assert(transformedBody.length > 0, "Transformed response body must not be empty");
    log("Optimized transformation delivered", true, `status=200 content-type=${transformedType}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(message);
    console.error(`FAIL: lifecycle step - ${message}`);
  } finally {
    // CLEANUP: delete ONLY the exact created asset
    if (createdFileId) {
      try {
        await client.files.delete(createdFileId);
        log("Deleted exact test asset", true, `fileId=${createdFileId}`);

        // Verify cleanup via management API (get should fail / not found)
        let confirmedGone = false;
        try {
          await client.files.get(createdFileId);
        } catch (err) {
          const status = (err as { status?: number }).status;
          const msg = err instanceof Error ? err.message.toLowerCase() : "";
          confirmedGone = status === 404 || msg.includes("not found") || msg.includes("404");
          if (!confirmedGone) throw err;
        }
        assert(confirmedGone, "Deleted asset must not be retrievable");
        log("Cleanup verified via management API", true, "asset no longer retrievable");
      } catch (cleanupError) {
        const message =
          cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
        failures.push(`cleanup: ${message}`);
        console.error(`FAIL: cleanup - ${message}`);
        if (createdFilePath) {
          console.error(`Manual cleanup may be required for test asset path: ${createdFilePath}`);
        }
      }
    } else {
      log("Cleanup skipped (no asset created)", true);
    }
  }

  if (failures.length > 0) {
    throw new Error(`Lifecycle verification failed (${failures.length} issue(s))`);
  }

  console.log("PASS: ImageKit SDK lifecycle verification complete (upload -> verify -> delete).");
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Unknown lifecycle error";
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
});
