import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../src/lib/db";
import {
  mediaAssetRepository,
  MediaAssetRepositoryError,
  type MediaAssetCreateInput,
  type MediaAssetRepositoryErrorCode,
} from "../src/lib/media/media-asset-repository.impl";
import { getUploadDestinationFolder, type UploadDestination } from "../src/lib/media/constants";

const EXPIRY_WINDOW_MS = 24 * 60 * 60 * 1000;
const EXPIRY_TOLERANCE_MS = 2_000;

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

function makeCreateInput(
  uploadedById: string,
  overrides?: Partial<MediaAssetCreateInput>,
): MediaAssetCreateInput {
  const fileKey = randomUUID();
  const destination: UploadDestination = "hero";
  const fileName = `${fileKey}.png`;
  const filePath = `${getUploadDestinationFolder(destination)}/${fileName}`;
  return {
    fileKey,
    fileName,
    filePath,
    destination,
    mimeType: "image/png",
    sizeBytes: 12345,
    width: 64,
    height: 32,
    uploadedById,
    ...overrides,
  };
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
}

async function expectRepoErrorCode(
  code: MediaAssetRepositoryErrorCode,
  fn: () => Promise<unknown>,
): Promise<MediaAssetRepositoryError> {
  try {
    await fn();
  } catch (error) {
    assert.ok(
      error instanceof MediaAssetRepositoryError,
      `Expected MediaAssetRepositoryError, got ${String(error)}`,
    );
    assert.equal(error.code, code, `Expected error code ${code}, got ${error.code}: ${error.message}`);
    return error;
  }
  assert.fail(`Expected rejection with code ${code}`);
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Do not run this test in production");
  }

  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  if (
    databaseUrl.hostname !== "localhost" ||
    databaseUrl.pathname !== "/kavis_recovery"
  ) {
    throw new Error(
      `Test database not allowed. Allowed: /kavis_recovery at localhost. Detected: ${databaseUrl.pathname} at ${databaseUrl.hostname}`,
    );
  }

  const beforeFingerprint = await databaseFingerprint();
  const createdKeys: string[] = [];
  let adminId = "";

  try {
    console.log("MediaAsset Repository Tests (Step 4.2.5.3.2)");

    const testUser = await prisma.user.create({
      data: {
        email: `test-${randomUUID()}@example.com`,
        name: "Media Asset Repository Test User",
        passwordHash: "hashed-password",
        isActive: true,
      },
    });
    adminId = testUser.id;

    // ---- Test 1: Valid creation of UPLOADING intent ----
    console.log("\n--- Test 1: Valid creation of UPLOADING intent ---");
    const createInput = makeCreateInput(adminId);
    const uploading = await mediaAssetRepository.createUploading(createInput);
    createdKeys.push(uploading.fileKey);

    assert.equal(uploading.fileKey, createInput.fileKey);
    assert.equal(uploading.fileName, createInput.fileName);
    assert.equal(uploading.filePath, createInput.filePath);
    assert.equal(uploading.destination, createInput.destination);
    assert.equal(uploading.mimeType, createInput.mimeType);
    assert.equal(uploading.sizeBytes, createInput.sizeBytes);
    assert.equal(uploading.width, createInput.width);
    assert.equal(uploading.height, createInput.height);
    assert.equal(uploading.status, "UPLOADING");
    assert.equal(uploading.uploadedById, adminId);
    assert.equal(uploading.fileId, null);
    assert.equal(uploading.url, null);
    assert.equal(uploading.expiresAt, null);
    assert.ok(uploading.updatedAt instanceof Date);

    console.log("PASS: Valid creation stores UPLOADING intent with nullable provider metadata");

    // ---- Test 2: Invalid uploader ----
    console.log("\n--- Test 2: Invalid uploader is rejected ---");
    for (const badUploader of [null, "", "not-a-uuid", randomUUID()]) {
      const input = makeCreateInput(badUploader as unknown as string);
      if (badUploader === null || badUploader === "" || badUploader === "not-a-uuid") {
        const error = await expectRepoErrorCode("MEDIA_ASSET_INVALID_INPUT", () =>
          mediaAssetRepository.createUploading(input),
        );
        assert.match(error.message, /uploadedById/);
      } else {
        await assert.rejects(
          () => mediaAssetRepository.createUploading(input),
          (error: unknown) => hasPrismaCode(error, "P2003"),
          "Non-existent uploader UUID must fail the foreign key constraint",
        );
      }
      const stored = await prisma.mediaAsset.findUnique({ where: { fileKey: input.fileKey } });
      assert.equal(stored, null, "No record should be created for an invalid uploader");
    }

    console.log("PASS: Missing, malformed, and non-existent uploader UUIDs are rejected");

    // ---- Test 3: Uniqueness conflict on fileKey ----
    console.log("\n--- Test 3: Uniqueness conflict on fileKey ---");
    await assert.rejects(
      () =>
        mediaAssetRepository.createUploading({
          ...makeCreateInput(adminId),
          fileKey: createInput.fileKey,
          fileName: `${createInput.fileKey}.png`,
          filePath: `${getUploadDestinationFolder("hero")}/${createInput.fileKey}.png`,
        }),
      (error: unknown) => hasPrismaCode(error, "P2002"),
      "Duplicate fileKey must fail the unique constraint",
    );

    console.log("PASS: Duplicate fileKey rejected by database unique constraint");

    // ---- Test 4: Duplicate filePath ----
    console.log("\n--- Test 4: Duplicate filePath ---");
    const legacyInput = makeCreateInput(adminId, {
      filePath: `${getUploadDestinationFolder("services")}/legacy-${randomUUID()}.png`,
    });
    await prisma.mediaAsset.create({
      data: {
        fileKey: legacyInput.fileKey,
        fileName: legacyInput.fileName,
        filePath: legacyInput.filePath,
        destination: "services",
        mimeType: "image/png",
        sizeBytes: 4096,
        width: 16,
        height: 16,
        status: "UPLOADING",
        uploadedById: adminId,
      },
    });
    createdKeys.push(legacyInput.fileKey);

    await expectRepoErrorCode("MEDIA_ASSET_INVALID_INPUT", () =>
      mediaAssetRepository.createUploading(
        makeCreateInput(adminId, { filePath: legacyInput.filePath }),
      ),
    );
    await assert.rejects(
      () =>
        prisma.mediaAsset.create({
          data: {
            fileKey: randomUUID(),
            fileName: `other-${randomUUID()}.png`,
            filePath: legacyInput.filePath,
            destination: "services",
            mimeType: "image/png",
            sizeBytes: 4096,
            width: 16,
            height: 16,
            status: "UPLOADING",
            uploadedById: adminId,
          },
        }),
      (error: unknown) => hasPrismaCode(error, "P2002"),
      "Duplicate filePath must fail the database unique constraint",
    );

    console.log("PASS: Duplicate filePath rejected by repository validation and database unique constraint");

    // ---- Test 5: Inconsistent identity ----
    console.log("\n--- Test 5: Inconsistent identity is rejected ---");
    const identityCases: Array<{ label: string; overrides: Partial<MediaAssetCreateInput> }> = [
      { label: "fileName not matching fileKey", overrides: { fileName: `wrong-${randomUUID()}.png` } },
      {
        label: "fileName extension not matching mimeType",
        overrides: {
          mimeType: "image/jpeg",
          fileName: `${randomUUID()}.png`,
        },
      },
      {
        label: "filePath not matching fileName",
        overrides: { filePath: `${getUploadDestinationFolder("hero")}/mismatch.png` },
      },
      {
        label: "filePath outside approved destination folder",
        overrides: { filePath: `/clients/kavis-construction/other/${randomUUID()}.png` },
      },
      {
        label: "unapproved destination",
        overrides: { destination: "_testing" as unknown as UploadDestination },
      },
      {
        label: "non-UUID fileKey",
        overrides: { fileKey: "not-a-uuid" },
      },
    ];
    for (const testCase of identityCases) {
      const input = makeCreateInput(adminId, testCase.overrides);
      await expectRepoErrorCode("MEDIA_ASSET_INVALID_INPUT", () =>
        mediaAssetRepository.createUploading(input),
      );
      assert.equal(await prisma.mediaAsset.findUnique({ where: { fileKey: input.fileKey } }), null);
    }

    console.log("PASS: Inconsistent fileKey/fileName/destination/filePath combinations rejected");

    // ---- Test 6: Finalize uploading with accurate 24-hour expiry ----
    console.log("\n--- Test 6: Finalize transitions to PENDING with accurate 24h expiry ---");
    const finalizeStart = Date.now();
    const finalized = await mediaAssetRepository.finalizeUploading({
      fileKey: createInput.fileKey,
      fileId: `ik_file_${randomUUID()}`,
      url: "https://ik.imagekit.io/clients/kavis-construction/hero/asset.png",
    });
    const finalizeEnd = Date.now();

    assert.equal(finalized.status, "PENDING");
    assert.ok(finalized.fileId);
    assert.equal(finalized.url, "https://ik.imagekit.io/clients/kavis-construction/hero/asset.png");
    assert.ok(finalized.expiresAt instanceof Date, "expiresAt must be a Date");
    assert.ok(
      finalized.expiresAt.getTime() >= finalizeStart + EXPIRY_WINDOW_MS - EXPIRY_TOLERANCE_MS &&
        finalized.expiresAt.getTime() <= finalizeEnd + EXPIRY_WINDOW_MS + EXPIRY_TOLERANCE_MS,
      `Expected ~24h expiry, got ${((finalized.expiresAt.getTime() - finalizeEnd) / 3_600_000).toFixed(3)}h`,
    );
    assert.ok(finalized.updatedAt >= finalized.createdAt, "updatedAt must be maintained");

    console.log(
      `PASS: Finalize sets PENDING, provider identity, and accurate 24h expiry (${(
        (finalized.expiresAt.getTime() - finalizeEnd) / 3_600_000
      ).toFixed(4)}h)`,
    );

    // ---- Test 7: Invalid transition - finalize already-PENDING record ----
    console.log("\n--- Test 7: Invalid transition - finalize already-PENDING record ---");
    const invalidTransitionError = await expectRepoErrorCode(
      "MEDIA_ASSET_INVALID_TRANSITION",
      () =>
        mediaAssetRepository.finalizeUploading({
          fileKey: finalized.fileKey,
          fileId: `ik_file_${randomUUID()}`,
          url: "https://ik.imagekit.io/clients/kavis-construction/hero/other.png",
        }),
    );
    assert.match(invalidTransitionError.message, /Invalid transition/);

    console.log(`PASS: Invalid transition rejected: ${invalidTransitionError.message}`);

    // ---- Test 8: Finalize non-existent fileKey ----
    console.log("\n--- Test 8: Finalize non-existent fileKey ---");
    const missingError = await expectRepoErrorCode("MEDIA_ASSET_NOT_FOUND", () =>
      mediaAssetRepository.finalizeUploading({
        fileKey: randomUUID(),
        fileId: `ik_file_${randomUUID()}`,
        url: "https://ik.imagekit.io/other.png",
      }),
    );
    assert.match(missingError.message, /does not exist/);

    console.log(`PASS: Non-existent fileKey rejected: ${missingError.message}`);

    // ---- Test 9: Duplicate provider fileId and failure preservation ----
    console.log("\n--- Test 9: Duplicate provider fileId preserves UPLOADING record ---");
    const conflictInput = makeCreateInput(adminId);
    const conflictRecord = await mediaAssetRepository.createUploading(conflictInput);
    createdKeys.push(conflictRecord.fileKey);

    const conflictError = await expectRepoErrorCode("MEDIA_ASSET_CONFLICT", () =>
      mediaAssetRepository.finalizeUploading({
        fileKey: conflictRecord.fileKey,
        fileId: finalized.fileId as string,
        url: "https://ik.imagekit.io/clients/kavis-construction/hero/conflict.png",
      }),
    );
    assert.match(conflictError.message, /already registered/);

    const afterConflict = await prisma.mediaAsset.findUnique({
      where: { fileKey: conflictRecord.fileKey },
    });
    assert.equal(afterConflict?.status, "UPLOADING");
    assert.equal(afterConflict?.fileId, null);
    assert.equal(afterConflict?.url, null);
    assert.equal(afterConflict?.expiresAt, null);

    const preserveInput = makeCreateInput(adminId);
    const preserveRecord = await mediaAssetRepository.createUploading(preserveInput);
    createdKeys.push(preserveRecord.fileKey);

    await expectRepoErrorCode("MEDIA_ASSET_NOT_FOUND", () =>
      mediaAssetRepository.finalizeUploading({
        fileKey: randomUUID(),
        fileId: `ik_file_${randomUUID()}`,
        url: "https://ik.imagekit.io/other.png",
      }),
    );
    const stillPreserving = await prisma.mediaAsset.findUnique({
      where: { fileKey: preserveRecord.fileKey },
    });
    assert.equal(stillPreserving?.status, "UPLOADING");
    assert.equal(stillPreserving?.fileId, null);
    assert.equal(stillPreserving?.url, null);
    assert.equal(stillPreserving?.expiresAt, null);

    console.log("PASS: Conflicting provider fileId and failed finalization leave UPLOADING records unchanged");

    // ---- Test 10: Concurrent finalization - only one succeeds ----
    console.log("\n--- Test 10: Concurrent finalization - only one succeeds ---");
    const concurrencyInput = makeCreateInput(adminId);
    const concurrencyRecord = await mediaAssetRepository.createUploading(concurrencyInput);
    createdKeys.push(concurrencyRecord.fileKey);

    const winnerFileId = `ik_concurrent_${randomUUID()}`;
    const winnerUrl = "https://ik.imagekit.io/clients/kavis-construction/hero/concurrent.png";
    const [result1, result2] = await Promise.allSettled([
      mediaAssetRepository.finalizeUploading({
        fileKey: concurrencyRecord.fileKey,
        fileId: winnerFileId,
        url: winnerUrl,
      }),
      mediaAssetRepository.finalizeUploading({
        fileKey: concurrencyRecord.fileKey,
        fileId: `ik_concurrent_${randomUUID()}`,
        url: "https://ik.imagekit.io/clients/kavis-construction/hero/concurrent-loser.png",
      }),
    ]);

    let fulfilledCount = 0;
    let rejectedReason: unknown;
    for (const result of [result1, result2]) {
      if (result.status === "fulfilled") {
        fulfilledCount += 1;
      } else {
        rejectedReason = result.reason;
      }
    }
    assert.equal(fulfilledCount, 1, "Exactly one concurrent finalization must succeed");
    assert.ok(
      rejectedReason instanceof MediaAssetRepositoryError &&
        rejectedReason.code === "MEDIA_ASSET_INVALID_TRANSITION",
      "Losing concurrent finalization must fail with invalid transition",
    );

    const finalRecord = await prisma.mediaAsset.findUnique({
      where: { fileKey: concurrencyRecord.fileKey },
    });
    assert.equal(finalRecord?.status, "PENDING");
    assert.equal(finalRecord?.fileId, winnerFileId);
    assert.equal(finalRecord?.url, winnerUrl);

    console.log("PASS: Concurrent finalization: exactly one succeeds, one rejected with invalid transition");

    console.log("\nAll MediaAsset Repository tests passed.");
  } finally {
    for (const fileKey of createdKeys) {
      await prisma.mediaAsset.deleteMany({ where: { fileKey } }).catch(() => {});
    }
    if (adminId) {
      await prisma.user.delete({ where: { id: adminId } }).catch(() => {});
    }
    const afterFingerprint = await databaseFingerprint();
    if (afterFingerprint === beforeFingerprint) {
      console.log("PASS: Before/after database fingerprints match (existing records unchanged)");
    } else {
      console.error("FAIL: Before/after database fingerprints differ");
      process.exitCode = 1;
    }
    await prisma.$disconnect();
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
