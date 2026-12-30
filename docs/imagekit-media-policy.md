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

## Media lifecycle cleanup worker & CLI safety (Batch B2)
- Scope: `runMediaLifecycleCleanup` (`src/lib/media/media-cleanup.impl.ts`, server wrapper `src/lib/media/media-cleanup.ts`) and operator CLI `scripts/cleanup-media.ts` with pure policy module `src/lib/media/media-cleanup-cli-policy.ts`. The worker is NOT scheduled by cron in this codebase; invocation is explicit.
- Eligible pools only: `DELETE_PENDING` and expired `PENDING` (plus stale `DELETING` claim recovery after `staleClaimMs`). Fresh `PENDING`, `UPLOADING`, `ATTACHED`, `DELETED`, and active (non-stale) `DELETING` rows are never claimed or deleted. Default dry-run performs zero DB writes and zero provider calls.
- Batch cap and queue ordering: `batchSize` is an integer `1..20` (default `20`); candidate selection is ordered by `updatedAt ASC, id ASC` across pools. `staleClaimMs` must be strictly greater than `providerTimeoutMs`.

### Strict provider identity verification before delete and on reconciliation
- Local identity is validated first (`fileId`, `filePath`, `fileKey`/`fileName`, `url` length/shape, destination folder under `/clients/kavis-construction`, dimensions/size sanity). Locally invalid rows are never sent to the provider and emit `INVALID_REGISTERED_IDENTITY`.
- Fresh candidates (`DELETE_PENDING` and expired `PENDING`) run a pre-delete provider `get` before any `delete`:
  - `get` response must pass strict registered identity verification (`verifyRegisteredUploadResponse`): matching `fileId`, `name` (exact `fileName`), `filePath`, configured HTTPS `url` (`urlEndpoint` origin/path match), `size`, `width`, and `height`.
  - Identity mismatch or malformed `get` payload: releases claim without burning a `delete` attempt, emits `PROVIDER_IDENTITY_MISMATCH`, outcome `skipped_invalid_identity`.
  - `get` 404: finalizes asset `DELETED` (`already_absent`) with 0 `delete` calls and `deleteAttempts` unchanged (0 on fresh claim).
  - Other `get` error (5xx, network, timeout): releases claim back to prior status/`expiresAt` (`retry_scheduled`) without calling `delete` and without burning a `delete` attempt.
- Stale `DELETING` recovery runs `get` before deciding: `get` 404 finalizes `reconciled_deleted` without `delete`; `get`-present matching file re-verifies references and reserves an attempt before retrying `delete`; max-attempt stale rows never call `delete` (`retry_exhausted`).

### Attempt accounting and reservation
- `claimFreshAsset` sets only `status: "DELETING"`, `deletionClaimId`, and `deletionClaimedAt`; it does NOT increment `deleteAttempts` or set `lastDeleteAttemptAt`.
- `deleteAttempts` increments and `lastDeleteAttemptAt`/`deletionClaimedAt` refresh happen atomically in `reserveDeleteAttempt`, immediately before an external `delete` dispatch and only after local identity, max-attempt (`< 3`), and committed-reference checks pass.
- `deleteAttempts` is therefore NOT burned by: local identity/reference/max-attempt skips, pre-delete `get` mismatch/failure/404, or `reserveDeleteAttempt` reference/max-attempt aborts.
- `releaseClaim` restores prior status and `expiresAt` for `PENDING` (expired `PENDING` keeps its prior `expiresAt`); non-attempt pre-verification releases also leave `deleteAttempts` and `lastDeleteAttemptAt` unchanged.

### Database fencing vs external-operation fencing
- Database fencing (exact): PostgreSQL transaction-scoped advisory locks (`pg_advisory_xact_lock` on `kavis:media-asset:<assetId>`), `ReadCommitted` post-lock re-reads, and `deletionClaimId` + `status: "DELETING"` compare-and-swap (`updateManyAndReturn`) on finalize/release/lease-refresh. If claim ownership changed, `finalizeWithFence`/`releaseWithFence` return `skipped_claimed` and never overwrite another worker's claim or mark a stolen claim `DELETED`. Advisory locks and DB transactions are NEVER held across external provider calls.
- External-operation fencing (limits overlapping remote `delete` calls, best-effort across processes):
  - Reservation refreshes `deletionClaimedAt` to `now` right before `delete`, so lease staleness is measured from reservation rather than initial claim.
  - SDK calls pass `{ maxRetries: 0, timeout: providerTimeoutMs, signal }` with an `AbortController` aborted on timeout; `staleClaimMs > providerTimeoutMs` prevents normal lease expiry while a timed call is still within its budget.
  - In-process unsettled `delete` registry (`inFlightProviderDeletes`): an entry is registered synchronously before invoking `provider.delete` and removed only when the underlying `provider.delete` promise actually settles (fulfills or rejects), not when the race timer fires.
  - While a `delete` for a `fileId` is still unsettled in this process, `executeDeleteAttemptOnClaimedAsset` refuses to dispatch a second `delete` (even after stale lease reclaim) and restores the burned attempt counter and prior `lastDeleteAttemptAt` (`retry_scheduled`).
  - After a `delete` timeout/uncertain error, reconciliation runs `get`. If `get` 404 confirms absence -> `reconciled_deleted`. If `get` finds the matching file (or fails, or mismatches while the `delete` call is still unsettled) and the prior `delete` is still unsettled, the worker KEEPS `DELETING` and refreshes the lease (`touchClaimLease`, `uncertain_pending`) instead of releasing to an immediately reclaimable state.
  - Read-only `get` calls MAY overlap an unsettled `delete` (reconciliation requires reading remote state while `delete` is in flight).
- Residual external-operation limits (be explicit):
  - `AbortSignal` cancellation is cooperative; a non-cooperative SDK/HTTP transport or a hung remote server may continue processing a request after client timeout.
  - The unsettled `delete` registry is per-process memory. Across separate processes (or after process exit/crash), once `deletionClaimedAt` ages past `staleClaimMs`, another process can reclaim and issue a new `delete` while an old network request is theoretically still running remotely.
  - Immutability of `fileId` and strict pre-delete identity verification confine any such overlapping retry to the exact same verified remote file; `maxRetries: 0` prevents SDK-level hidden retry multiplication.

### Anti-starvation queue rotation
- Non-actionable fresh skips that would otherwise permanently occupy the `updatedAt ASC` head of the queue (inconsistent claim state, `retry_exhausted`, `skipped_invalid_identity`, `skipped_referenced`) and equivalent non-actionable stale skips (`rotate: true`) bump ONLY `updatedAt` via a CAS update (`rotateSkippedCandidate`).
- Lifecycle fields (`status`, `expiresAt`, `deleteAttempts`, `lastDeleteAttemptAt`, `deletionClaimId`, `deletionClaimedAt`, `deletedAt`) and identity fields are untouched. Rotated rows move behind unprocessed candidates so eligible rows are reached within a bounded number of runs under `batchSize <= 20`.
- Dry-run NEVER rotates `updatedAt` or mutates any row.

### CMS attachment guard and residual limitations (direct SQL, TOCTOU, detective anomalies)
- Application-layer attach guard (`attachRegisteredMedia` in `src/lib/media/media-attachment-guard.ts`, used by Service create/update paths including `createAdminService` in `src/lib/services/repository.ts`): rejects `status !== "PENDING"` with `MediaAttachmentError` `SERVICE_MEDIA_CONFLICT` (HTTP 409), including `DELETING` and `DELETED`, and rejects any `deleteAttempts !== 0` / non-null claim or deletion timestamps.
- Only Service paths in this repository go through `attachRegisteredMedia`. The other six CMS reference models (`SiteContent`, `Banner`, `Project`, `ProjectImage`, `Blog`, `SiteSettings`) have no equivalent app-level `PENDING`-only attachment write path here; cleanup relies on pre-delete `verifyMediaReferences` checks across all 7 models (matching by `fileId`/`imagePublicId` or URL).
- Direct SQL / DB-level bypass: there are NO database foreign keys or triggers linking CMS image columns (e.g. `services.image_public_id`, `image_url`) to `media_assets`. Any direct SQL `UPDATE` can set `image_public_id`/`image_url` to reference a `DELETING` or even `DELETED` asset without error. Once a reference is committed BEFORE the worker's reference check runs, the worker detects it via `verifyMediaReferences` and skips deletion (`skipped_referenced`, `REFERENCED_ASSET_PROTECTED`, 0 `delete` calls).
- TOCTOU window: reference checks run inside DB transactions before external `delete`, but the remote ImageKit `delete` executes OUTSIDE any DB transaction (so advisory locks and row locks are released and provider I/O never blocks DB transactions). A CMS reference committed AFTER the last pre-delete reference check but BEFORE/DURING remote `delete` completion cannot prevent the remote file from being deleted.
- Detective-only post-delete anomalies: after a successful provider `delete`, `finalizeDeletedClaim` re-checks CMS references inside the finalize transaction; if references exist it still marks the asset `DELETED` and emits `REFERENCED_ASSET_PROTECTED` (`referenceCounts` populated). This anomaly (and all post-deletion anomaly reporting) is strictly DETECTIVE:
  - It does NOT prevent or undo the remote deletion, restore bytes in ImageKit, roll back `DELETED`, or modify/delete any CMS rows.
  - `verifyMediaReferences` sees committed database content only (read-committed visibility); uncommitted concurrent transactions are not visible until commit.

### Operator CLI safeguards (`scripts/cleanup-media.ts`)
- Pure policy checks run in `media-cleanup-cli-policy.ts` without importing `src/lib/db` or the worker.
- Default mode is dry-run (`--dry-run` default; `--execute` required to mutate). `--limit` accepts integers `1..20` only (default 20). Unknown flags, malformed `--confirm-database`, and out-of-range limits exit non-zero before connecting.
- `DATABASE_URL` must use `postgres://` or `postgresql://` and hostname `localhost`, `127.0.0.1`, or `::1`, with a single valid database path segment; checked BEFORE importing `src/lib/db`. Non-local hosts (and non-loopback `inet_server_addr()` on the live connection) are refused.
- After connecting, the CLI verifies `SELECT current_database(), host(inet_server_addr()), inet_server_port()` in one row: connected `databaseName` must equal the URL's database name and `serverAddress` must be `127.0.0.1` or `::1` (no port equality assumption).
- Execute confirmation: `kavis_media_test` allows `--execute` without `--confirm-database` (or with matching `--confirm-database=kavis_media_test`); any other database (including `kavis_recovery`) requires exact `--confirm-database=<databaseName>` for `--execute`, otherwise exits non-zero before running the worker. Dry-run on any verified loopback database requires no confirmation.
- Stdout on success is JSON `{ target, database, mode: "dry-run" | "execute", report }`; stderr errors are URL/credential-redacted and truncated.

### Verification basis (mocked provider only)
- Verified against isolated `localhost/kavis_media_test` with mocked `MediaCleanupProvider` (`scripts/test-media-cleanup-db.ts`, 21 groups, including real child-process `process.exit(1)` crashes and CLI subprocesses on `kavis_media_test` / dry-run-only `kavis_recovery`). No real ImageKit network calls were made in cleanup testing.
