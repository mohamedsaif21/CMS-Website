import assert from "node:assert/strict";

import {
  IMAGEKIT_ASSET_ROOT,
  MEDIA_MAX_FILE_SIZE_BYTES,
  MEDIA_MAX_DIMENSION_PX,
  MEDIA_MAX_TOTAL_PIXELS,
  MEDIA_MAX_FILES_PER_REQUEST,
  MEDIA_ALLOWED_IMAGE_MIME_TYPES,
  MEDIA_ALLOWED_IMAGE_EXTENSIONS,
  MEDIA_ALLOWED_FORMATS_LABEL,
  MEDIA_DISALLOW_ANIMATED_IMAGES,
  UPLOAD_DESTINATIONS,
  UPLOAD_DESTINATION_SEGMENTS,
  TEST_UPLOAD_DESTINATION,
  isUploadDestination,
  getUploadDestinationFolder,
  getTestUploadFolder,
  isAllowedImageMimeType,
  MEDIA_POLICY,
} from "../src/lib/media/constants";
import {
  MediaError,
  MediaPolicyError,
  MediaValidationError,
} from "../src/lib/media/errors";
import {
  assertAssetRoot,
  resolveMediaFolder,
  resolveUploadDestinationFolder,
} from "../src/lib/media/folders";

function test(name: string, fn: () => void): void {
  try {
    fn();
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

function expectThrows(name: string, fn: () => void, messageIncludes?: string): void {
  test(name, () => {
    let threw = false;
    try {
      fn();
    } catch (error) {
      threw = true;
      if (messageIncludes) {
        const message = error instanceof Error ? error.message : String(error);
        assert.ok(
          message.toLowerCase().includes(messageIncludes.toLowerCase()),
          `Expected error message to include "${messageIncludes}", got "${message}"`,
        );
      }
    }
    assert.equal(threw, true, "Expected function to throw");
  });
}

console.log("Media policy tests (Step 4.2.1)");

test("max file size is exactly 500000 bytes", () => {
  assert.equal(MEDIA_MAX_FILE_SIZE_BYTES, 500_000);
});

test("max dimensions and total pixels are defined", () => {
  assert.equal(MEDIA_MAX_DIMENSION_PX, 4096);
  assert.equal(MEDIA_MAX_TOTAL_PIXELS, 16_000_000);
});

test("max files per request is 1", () => {
  assert.equal(MEDIA_MAX_FILES_PER_REQUEST, 1);
});

test("allowed MIME types are JPEG/PNG/WebP only", () => {
  assert.deepEqual([...MEDIA_ALLOWED_IMAGE_MIME_TYPES], [
    "image/jpeg",
    "image/png",
    "image/webp",
  ]);
});

test("allowed extensions match allowed formats", () => {
  assert.deepEqual([...MEDIA_ALLOWED_IMAGE_EXTENSIONS], [
    ".jpg",
    ".jpeg",
    ".png",
    ".webp",
  ]);
  assert.equal(MEDIA_ALLOWED_FORMATS_LABEL, "JPEG, PNG, WebP");
});

test("animated images are disallowed", () => {
  assert.equal(MEDIA_DISALLOW_ANIMATED_IMAGES, true);
});

test("asset root is locked to client folder", () => {
  assert.equal(IMAGEKIT_ASSET_ROOT, "/clients/kavis-construction");
});

test("approved upload destinations are exactly the CMS content folders", () => {
  assert.deepEqual(UPLOAD_DESTINATIONS, {
    branding: "branding",
    hero: "hero",
    about: "about",
    partners: "partners",
    services: "services",
    projects: "projects",
    banners: "banners",
    blogs: "blogs",
  });
  assert.deepEqual([...UPLOAD_DESTINATION_SEGMENTS], [
    "branding",
    "hero",
    "about",
    "partners",
    "services",
    "projects",
    "banners",
    "blogs",
  ]);
});

test("_testing is reserved and not a CMS destination", () => {
  assert.equal(TEST_UPLOAD_DESTINATION, "_testing");
  assert.equal(isUploadDestination("_testing"), false);
  assert.equal(UPLOAD_DESTINATION_SEGMENTS.includes("_testing"), false);
});

test("isUploadDestination accepts known destinations only", () => {
  for (const key of Object.keys(UPLOAD_DESTINATIONS)) {
    assert.equal(isUploadDestination(key), true);
  }
  for (const bad of ["", "test", "_testing", "branding/", "/branding", "admin", "unknown", "services/../hero"]) {
    assert.equal(isUploadDestination(bad), false);
  }
});

test("destination folder resolves under client root", () => {
  assert.equal(getUploadDestinationFolder("branding"), "/clients/kavis-construction/branding");
  assert.equal(getUploadDestinationFolder("blogs"), "/clients/kavis-construction/blogs");
  assert.equal(getTestUploadFolder(), "/clients/kavis-construction/_testing");
});

test("MIME type guard accepts allowed types and rejects others", () => {
  for (const ok of ["image/jpeg", "image/png", "image/webp"]) {
    assert.equal(isAllowedImageMimeType(ok), true);
  }
  for (const bad of ["image/gif", "image/svg+xml", "image/avif", "application/pdf", "text/plain", "", "IMAGE/JPEG"]) {
    assert.equal(isAllowedImageMimeType(bad), false);
  }
});

test("MEDIA_POLICY summary matches constants (boundary values)", () => {
  assert.equal(MEDIA_POLICY.maxFileSizeBytes, 500_000);
  assert.equal(MEDIA_POLICY.maxDimensionPx, 4096);
  assert.equal(MEDIA_POLICY.maxTotalPixels, 16_000_000);
  assert.equal(MEDIA_POLICY.maxFilesPerRequest, 1);
  assert.equal(MEDIA_POLICY.disallowAnimatedImages, true);
  assert.equal(MEDIA_POLICY.assetRoot, "/clients/kavis-construction");
});

// Boundary/value checks
test("file size boundary: 500000 allowed by policy, 500001 is over", () => {
  assert.equal(500_000 <= MEDIA_MAX_FILE_SIZE_BYTES, true);
  assert.equal(500_001 <= MEDIA_MAX_FILE_SIZE_BYTES, false);
});

test("dimension boundary: 4096 allowed, 4097 over", () => {
  assert.equal(4096 <= MEDIA_MAX_DIMENSION_PX, true);
  assert.equal(4097 <= MEDIA_MAX_DIMENSION_PX, false);
});

test("total pixels boundary: 16,000,000 allowed, 16,000,001 over", () => {
  assert.equal(4000 * 4000 <= MEDIA_MAX_TOTAL_PIXELS, true);
  assert.equal(16_000_001 <= MEDIA_MAX_TOTAL_PIXELS, false);
});

// Destination resolution (uses controlled resolver; no arbitrary paths)
test("resolveUploadDestinationFolder resolves approved destinations", () => {
  assert.equal(resolveUploadDestinationFolder("services"), "/clients/kavis-construction/services");
  assert.equal(resolveUploadDestinationFolder("projects"), "/clients/kavis-construction/projects");
});

expectThrows("resolveUploadDestinationFolder rejects unknown destination", () => {
  // @ts-expect-error - intentionally invalid
  resolveUploadDestinationFolder("admin");
}, "Invalid upload destination");

expectThrows("resolveMediaFolder rejects traversal", () => {
  resolveMediaFolder("../secrets");
}, "traversal");

expectThrows("resolveMediaFolder rejects backslash traversal", () => {
  resolveMediaFolder("..\\secrets");
}, "traversal");

expectThrows("resolveMediaFolder rejects absolute-looking weird segment", () => {
  resolveMediaFolder("/../etc");
}, "traversal");

expectThrows("resolveMediaFolder rejects invalid characters", () => {
  resolveMediaFolder("services;rm -rf");
}, "invalid");

test("resolveMediaFolder allows controlled _testing segment", () => {
  assert.equal(resolveMediaFolder("_testing"), "/clients/kavis-construction/_testing");
});

test("resolveMediaFolder allows approved nested-safe segments", () => {
  assert.equal(resolveMediaFolder("services"), "/clients/kavis-construction/services");
});

test("assertAssetRoot accepts locked root only", () => {
  assert.equal(assertAssetRoot("/clients/kavis-construction"), "/clients/kavis-construction");
  assert.equal(assertAssetRoot("/clients/kavis-construction/"), "/clients/kavis-construction");
});

expectThrows("assertAssetRoot rejects root outside client scope", () => {
  assertAssetRoot("/clients/other");
}, "within");

expectThrows("assertAssetRoot rejects traversal-like root", () => {
  assertAssetRoot("/clients/kavis-construction/../other");
}, "within");

// Typed errors
test("MediaPolicyError has code/name/status", () => {
  const err = new MediaPolicyError({
    code: "MEDIA_FILE_TOO_LARGE",
    message: "too large",
    status: 413,
  });
  assert.ok(err instanceof Error);
  assert.ok(err instanceof MediaError);
  assert.equal(err.name, "MediaPolicyError");
  assert.equal(err.code, "MEDIA_FILE_TOO_LARGE");
  assert.equal(err.status, 413);
});

test("MediaValidationError carries issues", () => {
  const err = new MediaValidationError([
    { field: "file", message: "Unsupported format", code: "MEDIA_UNSUPPORTED_FORMAT" },
    { field: "file", message: "Too large", code: "MEDIA_FILE_TOO_LARGE" },
  ]);
  assert.ok(err instanceof MediaError);
  assert.equal(err.name, "MediaValidationError");
  assert.equal(err.code, "MEDIA_UNSUPPORTED_FORMAT");
  assert.equal(err.issues.length, 2);
  assert.equal(err.status, 400);
});

console.log("All media policy tests passed.");
