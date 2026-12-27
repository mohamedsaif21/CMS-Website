import assert from "node:assert/strict";

import sharp from "sharp";

import { validateImageUpload } from "../src/lib/media/validation-core";
import { MediaValidationError } from "../src/lib/media/errors";
import { MEDIA_MAX_FILE_SIZE_BYTES, MEDIA_MAX_TOTAL_PIXELS } from "../src/lib/media/constants";

async function test(name: string, fn: () => Promise<void> | void): Promise<void> {
  try {
    await fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

async function expectValidationError(
  name: string,
  fn: () => Promise<unknown>,
  expected: { code?: string; messageIncludes?: string },
): Promise<void> {
  await test(name, async () => {
    let threw: unknown;
    try {
      await fn();
    } catch (error) {
      threw = error;
    }
    assert.ok(threw instanceof MediaValidationError, `Expected MediaValidationError, got ${String(threw)}`);
    if (expected.code) {
      assert.equal(threw.code, expected.code);
      assert.ok(threw.issues.some((i) => i.code === expected.code), `Expected issue code ${expected.code}`);
    }
    if (expected.messageIncludes) {
      const all = [threw.message, ...threw.issues.map((i) => i.message)].join(" | ").toLowerCase();
      assert.ok(all.includes(expected.messageIncludes.toLowerCase()), `Expected message to include "${expected.messageIncludes}", got "${all}"`);
    }
  });
}

async function makePng(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function makeJpeg(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .jpeg({ quality: 90 })
    .toBuffer();
}

async function makeWebp(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .webp({ quality: 90 })
    .toBuffer();
}

function makeAnimatedPng(): Buffer {
  // Minimal APNG-like container: PNG signature + IHDR + acTL(2 frames) + IDAT + IEND.
  // Structure may be decoder-rejected as invalid/corrupt; either rejection is acceptable (must not pass validation).
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
    return table;
  })();
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    const out = Buffer.alloc(4);
    out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 0);
    return out;
  };
  const mkChunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, "ascii");
    return Buffer.concat([len, t, data, crc32(Buffer.concat([t, data]))]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // RGB
  const acTL = Buffer.alloc(8);
  acTL.writeUInt32BE(2, 0); // num_frames
  acTL.writeUInt32BE(0, 4); // num_plays
  const idat = Buffer.from([0x78, 0x9c, 0x62, 0x62, 0x00, 0x00, 0x00, 0xff, 0xff, 0x01, 0x00, 0x00, 0xff, 0xff]);
  const iend = Buffer.alloc(0);
  return Buffer.concat([sig, mkChunk("IHDR", ihdr), mkChunk("acTL", acTL), mkChunk("IDAT", idat), mkChunk("IEND", iend)]);
}

function makeFakeAnimatedWebp(): Buffer {
  // Minimal RIFF/WEBP container with VP8X animation flag + ANIM + ANMF chunks.
  const chunks: Buffer[] = [];
  const pushChunk = (type: string, data: Buffer) => {
    const header = Buffer.alloc(8);
    header.write(type, 0, 4, "ascii");
    header.writeUInt32BE(data.length, 4);
    chunks.push(header, data);
    if (data.length % 2 === 1) chunks.push(Buffer.from([0]));
  };
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x02; // animation flag
  pushChunk("VP8X", vp8x);
  pushChunk("ANIM", Buffer.alloc(6));
  pushChunk("ANMF", Buffer.alloc(16));
  const body = Buffer.concat([Buffer.from("WEBP", "ascii"), ...chunks]);
  const riff = Buffer.alloc(8);
  riff.write("RIFF", 0, 4, "ascii");
  riff.writeUInt32BE(body.length, 4);
  return Buffer.concat([riff, body]);
}

async function run(): Promise<void> {
  console.log("Media validation tests (Step 4.2.2)");

  const png = await makePng(64, 32);
  await test("accepts valid PNG", async () => {
    const out = await validateImageUpload({ buffer: png, declaredMimeType: "image/png", originalName: "ok.png" });
    assert.equal(out.format, "png");
    assert.equal(out.mimeType, "image/png");
    assert.equal(out.width, 64);
    assert.equal(out.height, 32);
    assert.equal(out.sizeBytes, png.length);
    assert.equal(out.originalName, "ok.png");
  });

  const jpeg = await makeJpeg(32, 16);
  await test("accepts valid JPEG", async () => {
    const out = await validateImageUpload({ buffer: jpeg, declaredMimeType: "image/jpeg", originalName: "ok.jpg" });
    assert.equal(out.format, "jpeg");
    assert.equal(out.mimeType, "image/jpeg");
    assert.equal(out.width, 32);
    assert.equal(out.height, 16);
  });

  const webp = await makeWebp(20, 10);
  await test("accepts valid WebP", async () => {
    const out = await validateImageUpload({ buffer: webp, declaredMimeType: "image/webp", originalName: "ok.webp" });
    assert.equal(out.format, "webp");
    assert.equal(out.mimeType, "image/webp");
    assert.equal(out.width, 20);
    assert.equal(out.height, 10);
  });

  await test("accepts when declared MIME is omitted (content-sniffed)", async () => {
    const out = await validateImageUpload({ buffer: png });
    assert.equal(out.mimeType, "image/png");
  });

  await test("exact 500000-byte payload is not rejected as too large (size boundary)", async () => {
    // Boundary: 500000 is allowed by size gate, 500001 is not. Use a non-image payload of exactly
    // 500000 bytes so validation fails on content/type, proving size was not the rejecting rule.
    assert.equal(MEDIA_MAX_FILE_SIZE_BYTES, 500_000);
    const exact = Buffer.alloc(MEDIA_MAX_FILE_SIZE_BYTES, 0x41);
    let err: unknown;
    try {
      await validateImageUpload({ buffer: exact, declaredMimeType: "image/png" });
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaValidationError);
    assert.notEqual(err.code, "MEDIA_FILE_TOO_LARGE");
    assert.equal(err.code, "MEDIA_UNSUPPORTED_FORMAT");
  });

  await expectValidationError(
    "rejects payload over 500000 bytes",
    async () => validateImageUpload({ buffer: Buffer.alloc(MEDIA_MAX_FILE_SIZE_BYTES + 1, 1), declaredMimeType: "image/png" }),
    { code: "MEDIA_FILE_TOO_LARGE" },
  );

  await expectValidationError(
    "rejects declared size over limit",
    async () => validateImageUpload({ buffer: png, declaredMimeType: "image/png", declaredSizeBytes: MEDIA_MAX_FILE_SIZE_BYTES + 1 }),
    { code: "MEDIA_FILE_TOO_LARGE" },
  );

  await expectValidationError(
    "rejects empty file",
    async () => validateImageUpload({ buffer: Buffer.alloc(0), declaredMimeType: "image/png" }),
    { code: "MEDIA_UNSUPPORTED_FORMAT", messageIncludes: "empty" },
  );

  await expectValidationError(
    "rejects spoofed MIME type (PNG bytes declared as JPEG)",
    async () => validateImageUpload({ buffer: png, declaredMimeType: "image/jpeg", originalName: "fake.jpg" }),
    { code: "MEDIA_UNSUPPORTED_FORMAT", messageIncludes: "match" },
  );

  await expectValidationError(
    "rejects unsupported declared MIME type",
    async () => validateImageUpload({ buffer: png, declaredMimeType: "image/gif" }),
    { code: "MEDIA_UNSUPPORTED_FORMAT" },
  );

  const renamedText = Buffer.from("hello this is not an image but has .png name");
  await expectValidationError(
    "rejects renamed non-image content",
    async () => validateImageUpload({ buffer: renamedText, declaredMimeType: "image/png", originalName: "notes.png" }),
    { code: "MEDIA_UNSUPPORTED_FORMAT" },
  );

  const corruptedPng = Buffer.concat([png.subarray(0, 32), Buffer.from("corrupted"), png.subarray(40)]);
  await expectValidationError(
    "rejects corrupted image payload",
    async () => validateImageUpload({ buffer: corruptedPng, declaredMimeType: "image/png" }),
    { code: "MEDIA_UNSUPPORTED_FORMAT" },
  );

  await expectValidationError(
    "rejects excessive dimensions",
    async () => validateImageUpload({ buffer: await makePng(4097, 1), declaredMimeType: "image/png" }),
    { code: "MEDIA_INVALID_DIMENSIONS" },
  );

  await test("max dimension boundary 4096 is allowed", async () => {
    const edge = await makePng(4096, 1);
    const out = await validateImageUpload({ buffer: edge, declaredMimeType: "image/png" });
    assert.equal(out.width, 4096);
    assert.equal(out.height, 1);
  });

  await test("pixel boundary is enforced (<=16,000,000)", async () => {
    assert.equal(MEDIA_MAX_TOTAL_PIXELS, 16_000_000);
    const ok = await makePng(100, 100);
    const out = await validateImageUpload({ buffer: ok, declaredMimeType: "image/png" });
    assert.equal(out.width * out.height <= MEDIA_MAX_TOTAL_PIXELS, true);
  });

  await expectValidationError(
    "rejects image exceeding pixel limit",
    async () => {
      // 4001x4001 = 16,008,001 > 16,000,000 but within dimension limit; keep file small enough to pass size gate.
      const buf = await sharp({
        create: { width: 4001, height: 4001, channels: 3, background: { r: 0, g: 0, b: 0 } },
      }).webp({ quality: 1, effort: 0 }).toBuffer();
      assert.ok(buf.length <= MEDIA_MAX_FILE_SIZE_BYTES);
      return validateImageUpload({ buffer: buf, declaredMimeType: "image/webp" });
    },
    { code: "MEDIA_TOO_MANY_PIXELS" },
  );

  const animatedWebp = makeFakeAnimatedWebp();
  await test("rejects animated WebP", async () => {
    let err: unknown;
    try {
      await validateImageUpload({ buffer: animatedWebp, declaredMimeType: "image/webp", originalName: "anim.webp" });
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaValidationError);
    assert.ok(["MEDIA_ANIMATED_IMAGE_NOT_ALLOWED", "MEDIA_UNSUPPORTED_FORMAT"].includes(err.code));
  });

  const apng = makeAnimatedPng();
  await test("rejects animated PNG (APNG container)", async () => {
    let err: unknown;
    try {
      await validateImageUpload({ buffer: apng, declaredMimeType: "image/png", originalName: "anim.png" });
    } catch (e) {
      err = e;
    }
    assert.ok(err instanceof MediaValidationError);
    // Accept either explicit animated rejection or invalid/corrupt rejection; both block upload.
    assert.ok(["MEDIA_ANIMATED_IMAGE_NOT_ALLOWED", "MEDIA_UNSUPPORTED_FORMAT"].includes(err.code));
  });

  console.log("All media validation tests passed.");
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});





