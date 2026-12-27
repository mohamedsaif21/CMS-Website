import assert from "node:assert/strict";

import sharp from "sharp";
import { NextResponse } from "next/server";

import { handleAdminImageUpload } from "../src/app/api/admin/images/upload/handler";
import type { NormalizedUploadResult, UploadImageInput } from "../src/lib/media/upload-core.impl";

type MockState = {
  auth: { admin: { id: string } | null; error: NextResponse | null };
  rate: { allowed: boolean; retryAfter: number; attempts: number };
  rateCalls: string[];
  uploadCalls: unknown[];
  uploadResult?: NormalizedUploadResult;
  uploadThrow?: unknown;
};

const state: MockState = {
  auth: { admin: { id: "admin-1" }, error: null },
  rate: { allowed: true, retryAfter: 0, attempts: 1 },
  rateCalls: [],
  uploadCalls: [],
};

function reset() {
  state.auth = { admin: { id: "admin-1" }, error: null };
  state.rate = { allowed: true, retryAfter: 0, attempts: 1 };
  state.rateCalls = [];
  state.uploadCalls = [];
  state.uploadResult = undefined;
  state.uploadThrow = undefined;
}

const deps = {
  requireApiAdmin: async () => state.auth,
  consumeRateLimit: async (adminId: string) => { state.rateCalls.push(adminId); return state.rate; },
  uploadImage: async (input: UploadImageInput): Promise<NormalizedUploadResult> => {
    state.uploadCalls.push(input);
    if (state.uploadThrow) throw state.uploadThrow;
    return state.uploadResult ?? {
      fileId: "ik_1",
      imagePublicId: "ik_1",
      url: "https://ik.imagekit.io/demo/clients/kavis-construction/hero/a.png",
      filePath: "/clients/kavis-construction/hero/a.png",
      name: "a.png",
      width: 64,
      height: 32,
      size: 123,
      mimeType: "image/png",
      format: "png",
      destination: "hero",
      folder: "/clients/kavis-construction/hero",
    };
  },
};

async function test(name: string, fn: () => Promise<void> | void) {
  reset();
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

function multipart(parts: Array<{ name: string; filename?: string; contentType?: string; value: string | Buffer }>, boundary = "----boundary123"): { body: Buffer; contentType: string } {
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

async function makePng(): Promise<Buffer> {
  return sharp({ create: { width: 64, height: 32, channels: 3, background: { r: 1, g: 2, b: 3 } } }).png().toBuffer();
}

async function run() {
  console.log("Admin image upload route tests (Step 4.2.4)");
  const png = await makePng();

  await test("rejects unauthenticated request", async () => {
    state.auth = { admin: null, error: NextResponse.json({ success: false, message: "Authentication required" }, { status: 401 }) };
    const req = new Request("http://localhost/api/admin/images/upload", { method: "POST", body: png as unknown as BodyInit });
    const res = await handleAdminImageUpload(req, deps);
    assert.equal(res.status, 401);
    assert.equal(state.rateCalls.length, 0);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("rejects invalid origin", async () => {
    const { body, contentType } = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
    ]);
    const req = new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": contentType, origin: "https://evil.example" }, body: body as unknown as BodyInit });
    const res = await handleAdminImageUpload(req, deps);
    const json = await res.json();
    assert.equal(res.status, 403);
    assert.equal(json.code, "INVALID_ORIGIN");
    assert.equal(state.rateCalls.length, 0);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("rejects oversized content-length before reading body/rate limit/upload", async () => {
    const { body, contentType } = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
    ]);
    const req = new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": contentType, "content-length": "700000" }, body: body as unknown as BodyInit });
    const res = await handleAdminImageUpload(req, deps);
    const json = await res.json();
    assert.equal(res.status, 413);
    assert.equal(json.code, "REQUEST_TOO_LARGE");
    assert.equal(state.rateCalls.length, 0);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("rejects missing/malformed multipart content type", async () => {
    const req = new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    const res = await handleAdminImageUpload(req, deps);
    assert.equal(res.status, 415);
    assert.equal(state.rateCalls.length, 0);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("rejects unexpected field and duplicate file field", async () => {
    const bad = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
      { name: "oops", value: "x" },
    ]);
    let res = await handleAdminImageUpload(new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": bad.contentType }, body: bad.body as unknown as BodyInit }), deps);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "UNEXPECTED_FIELD");
    assert.deepEqual(state.rateCalls, ["admin-1"]); // auth+shape ok => rate limit consumed before body parse
    assert.equal(state.uploadCalls.length, 0);

    reset();
    const dup = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
      { name: "file", filename: "b.png", contentType: "image/png", value: png },
    ]);
    res = await handleAdminImageUpload(new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": dup.contentType }, body: dup.body as unknown as BodyInit }), deps);
    assert.equal(res.status, 400);
    assert.equal((await res.json()).code, "TOO_MANY_FILES");
    assert.deepEqual(state.rateCalls, ["admin-1"]);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("rejects invalid destination before upload service", async () => {
    const { body, contentType } = multipart([
      { name: "destination", value: "_testing" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
    ]);
    const res = await handleAdminImageUpload(new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": contentType }, body: body as unknown as BodyInit }), deps);
    const json = await res.json();
    assert.equal(res.status, 400);
    assert.equal(json.code, "INVALID_DESTINATION");
    assert.deepEqual(state.rateCalls, ["admin-1"]); // parsed after rate-limit consume
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("enforces rate limit and makes no provider/upload call when limited", async () => {
    state.rate = { allowed: false, retryAfter: 42, attempts: 11 };
    const { body, contentType } = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
    ]);
    const res = await handleAdminImageUpload(new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": contentType } }), deps);
    const json = await res.json();
    assert.equal(res.status, 429);
    assert.equal(res.headers.get("Retry-After"), "42");
    assert.equal(json.code, "RATE_LIMITED");
    assert.deepEqual(state.rateCalls, ["admin-1"]);
    assert.equal(state.uploadCalls.length, 0);
  });

  await test("accepts valid upload and returns normalized 201 response", async () => {
    const { body, contentType } = multipart([
      { name: "destination", value: "hero" },
      { name: "file", filename: "a.png", contentType: "image/png", value: png },
    ]);
    const res = await handleAdminImageUpload(new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": contentType, origin: "http://localhost" }, body: body as unknown as BodyInit }), deps);
    const json = await res.json();
    assert.equal(res.status, 201);
    assert.equal(json.success, true);
    assert.equal(json.data.imagePublicId, "ik_1");
    assert.equal(json.data.destination, "hero");
    assert.deepEqual(state.rateCalls, ["admin-1"]);
    assert.equal(state.uploadCalls.length, 1);
    const call = state.uploadCalls[0] as
      | { destination: string; declaredMimeType: string; originalName: string; buffer: Buffer }
      | undefined;
    assert.ok(call);
    assert.equal(call.destination, "hero");
    assert.equal(call.declaredMimeType, "image/png");
    assert.equal(call.originalName, "a.png");
    assert.equal(Buffer.isBuffer(call.buffer), true);
  });

  await test("missing content-length oversized body is rejected by bounded read", async () => {
    const big = Buffer.alloc(600_001, 1);
    const req = new Request("http://localhost/api/admin/images/upload", { method: "POST", headers: { "content-type": "multipart/form-data; boundary=----boundary123" }, body: big as unknown as BodyInit });
    const res = await handleAdminImageUpload(req, deps);
    const json = await res.json();
    assert.equal(res.status, 413);
    assert.equal(json.code, "REQUEST_TOO_LARGE");
    assert.equal(state.uploadCalls.length, 0);
  });

  console.log("All admin image upload route tests passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
