# ImageKit Media Policy (Kavis Construction CMS)

## Scope
- Provider: ImageKit (`@imagekit/nodejs`).
- Asset root (locked): `/clients/kavis-construction`.
- Test-only location: `/clients/kavis-construction/_testing` (temporary assets; never production content).

## Approved CMS upload policy (enforced by constants in `src/lib/media/constants.ts`)
- Max file size: **500,000 bytes (500 KB)** hard limit.
- Allowed formats: **JPEG, PNG, WebP** only (`image/jpeg`, `image/png`, `image/webp`).
- Animated images: **disallowed** (animated PNG/WebP rejected).
- Max image dimensions: **4096 x 4096 px** (width and height each <= 4096).
- Max total pixels: **16,000,000**.
- Max files per request: **1**.
- Validation required on **both frontend and backend** (type, extension/MIME, byte size, dimensions/pixels). Backend validation is authoritative.
- Access control: **administrator-only uploads** (authenticated admin session required). No public/anonymous uploads.

## Server-side validation (Step 4.2.2)
- Reusable server-only service: `src/lib/media/validation.ts` (exports) / `src/lib/media/validation-core.ts` (implementation) via `validateImageUpload(...)`.
- Inspects actual binary content (magic bytes + Sharp metadata + full decode), not filename/declared MIME alone.
- Rejects: empty/non-image payloads, unsupported formats, MIME/content mismatch, corrupted/truncated images, over-limit size/dimensions/pixels, animated PNG/WebP.
- Decoder safety: Sharp runs with `limitInputPixels=16,000,000` and `failOn:"warning"`; dimensions/pixels are checked before full decode and full decode is still required.
- No silent compression/resize/re-encode; validated original bytes are returned with normalized metadata.

## Server-side upload service (Step 4.2.3)
- Reusable server-only service: `src/lib/media/upload.ts` / `src/lib/media/upload-core.ts` (server wrapper) / `src/lib/media/upload-core.impl.ts` (testable implementation).
- Accepts only typed production destinations (`branding, hero, about, partners, services, projects, banners, blogs`); rejects `_testing`, arbitrary paths, and external URLs.
- Validates every image locally before any ImageKit SDK call; zero provider calls for rejected inputs.
- Uploads validated bytes only (base64 payload) to the resolved client folder with UUID filename + detected extension (`jpg/png/webp`), `useUniqueFileName=false`, `overwriteFile=false`.
- Validates provider response: requires `fileId`, HTTPS `url`, `filePath` inside resolved destination folder, and matching `size`/`width`/`height`.
- Maps ImageKit `fileId` to `imagePublicId` for existing Prisma field contract and returns normalized metadata.
- Errors are sanitized (no SDK internals/credentials). No blind retries.

## Ambiguous upload failures / orphan cleanup
- If upload throws after provider contact (network/timeout/unknown SDK failure), state is **ambiguous**: the asset may already exist in ImageKit.
- Do **not** blindly retry. First check ImageKit by expected folder/name or reconcile against returned/stored `fileId`; delete confirmed orphan only when safe and within approved client scope.
- API/UI layers should surface a safe "upload may not have completed; verify before retrying" message and require explicit operator/developer reconciliation for ambiguous cases.

## Approved upload destinations (typed; no arbitrary folder paths)
- `branding`, `hero`, `about`, `partners`, `services`, `projects`, `banners`, `blogs`
- Resolved as `/clients/kavis-construction/<destination>`.
- `_testing` is reserved exclusively for development scripts and is **not** a CMS upload destination.

## Storage & safety
- Storage mapping: persist ImageKit `fileId` in existing Prisma `imagePublicId` field; persist delivery URL in existing URL field. No schema changes.
- Foldering: uploads must resolve inside `/clients/kavis-construction` (reject traversal / outside-root targets / arbitrary paths).
- Never log secrets, never expose private key to browser/client bundles, never delete non-test assets from scripts.

## Dependency decision
- `sharp@0.35.6` is declared in `package.json` as the image inspection/decoding dependency (it was already present in the environment/lockfile). Chosen because it provides libvips-backed format detection, metadata, pixel-limit enforcement, and full decode verification needed for strict server-side validation.

## Operational notes
- Use `scripts/test-imagekit-connectivity.ts` for read-only auth/scope checks.
- Use `scripts/test-imagekit-lifecycle.ts` for temporary upload->verify->delete lifecycle verification (creates/deletes only its own `_testing` asset).
- Use `scripts/test-media-policy.ts` for policy/destination/boundary validation.
- Use `scripts/test-media-validation.ts` for image validation (valid formats, size boundaries, dimension/pixel limits, corruption, animation, spoofed MIME).
- Use `scripts/test-media-upload.ts` for mocked upload-service behavior (no real provider calls).
- Do not store secrets in repo; use `.env` locally and secure env vars in deployment.
