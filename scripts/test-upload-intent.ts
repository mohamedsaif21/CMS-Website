import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import sharp from "sharp";

import { prisma } from "../src/lib/db";
import {
  prepareRegisteredUpload,
  type PrepareRegisteredUploadDeps,
} from "../src/lib/media/upload-intent.impl";
import { mediaAssetRepository } from "../src/lib/media/media-asset-repository.impl";
import { getUploadDestinationFolder, type UploadDestination } from "../src/lib/media/constants";
import { MediaPolicyError, MediaValidationError } from "../src/lib/media/errors";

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
  width = 64,
  height = 32,
): Promise<Buffer> {
  const image = sharp({
    create: { width, height, channels: 3, background: { r: 20, g: 40, b: 60 } },
  });
  if (format === "png") return image.png({ compressionLevel: 9 }).toBuffer();
  if (format === "jpeg") return image.jpeg({ quality: 80 }).toBuffer();
  return image.webp({ quality: 80 }).toBuffer();
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === code
  );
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
    console.log("Registered Upload Preparation Tests (Step 4.2.5.3.3 / 4.2.5.3.4)");

    const testUser = await prisma.user.create({
      data: {
        email: `test-${randomUUID()}@example.com`,
        name: "Upload Intent Registration Test User",
        passwordHash: "hashed-password",
        isActive: true,
      },
    });
    adminId = testUser.id;
    const pngBuffer = await makeImage("png");

    console.log("\n--- Test 1: Invalid images prevent database insertion ---");
    const invalidImageCases: Array<{
      label: string;
      buffer: Buffer;
      extra?: Partial<Parameters<typeof prepareRegisteredUpload>[0]>;
    }> = [
      { label: "corrupt payload", buffer: Buffer.from("not-an-image", "utf8") },
      {
        label: "spoofed MIME type",
        buffer: pngBuffer,
        extra: { declaredMimeType: "image/jpeg" },
      },
      {
        label: "oversized payload",
        buffer: Buffer.concat([pngBuffer, Buffer.alloc(500_001 - pngBuffer.length)]),
      },
    ];
    for (const testCase of invalidImageCases) {
      const assetCountBefore = await prisma.mediaAsset.count();
      await assert.rejects(
        () =>
          prepareRegisteredUpload({
            buffer: testCase.buffer,
            destination: "hero",
            adminUserId: adminId,
            ...testCase.extra,
          }),
        MediaValidationError,
        `${testCase.label} must fail validation`,
      );
      assert.equal(await prisma.mediaAsset.count(), assetCountBefore);
    }
    console.log("PASS: Invalid images fail validation before DB insertion");

    console.log("\n--- Test 2: Invalid destinations prevent database insertion ---");
    for (const destination of ["_testing", "unknown-folder", ""] as unknown as UploadDestination[]) {
      const assetCountBefore = await prisma.mediaAsset.count();
      await assert.rejects(
        () => prepareRegisteredUpload({ buffer: pngBuffer, destination, adminUserId: adminId }),
        (error: unknown) =>
          error instanceof MediaPolicyError &&
          error.code === "MEDIA_INVALID_DESTINATION",
        `Destination "${destination}" must be rejected`,
      );
      assert.equal(await prisma.mediaAsset.count(), assetCountBefore);
    }
    console.log("PASS: Invalid destinations are rejected before DB insertion");

    console.log("\n--- Test 3: Missing or invalid uploader identity prevents database insertion ---");
    const nonExistentUuid = randomUUID();
    for (const badUploader of [null, "", "not-a-uuid", nonExistentUuid]) {
      const assetCountBefore = await prisma.mediaAsset.count();
      await assert.rejects(
        () =>
          prepareRegisteredUpload({
            buffer: pngBuffer,
            destination: "hero",
            adminUserId: badUploader as unknown as string,
          }),
        (error: unknown) =>
          badUploader === nonExistentUuid
            ? hasPrismaCode(error, "P2003")
            : typeof error === "object" &&
              error !== null &&
              "code" in error &&
              (error as { code?: unknown }).code === "MEDIA_ASSET_INVALID_INPUT",
        `Uploader "${String(badUploader)}" must be rejected`,
      );
      assert.equal(await prisma.mediaAsset.count(), assetCountBefore);
    }
    console.log("PASS: Missing, malformed, and non-existent administrator UUIDs prevent DB insertion");

    console.log("\n--- Test 4: Database failures preserve existing records ---");
    await assert.rejects(
      () =>
        prepareRegisteredUpload(
          { buffer: pngBuffer, destination: "hero", adminUserId: adminId },
          {
            createUploading: async () => {
              throw new Error("simulated database failure");
            },
          } satisfies PrepareRegisteredUploadDeps,
        ),
      /simulated database failure/,
    );

    const existingKey = randomUUID();
    const existingFileName = `${existingKey}.png`;
    const existingFilePath = `${getUploadDestinationFolder("hero")}/${existingFileName}`;
    const existingAsset = await mediaAssetRepository.createUploading({
      fileKey: existingKey,
      fileName: existingFileName,
      filePath: existingFilePath,
      destination: "hero",
      mimeType: "image/png",
      sizeBytes: pngBuffer.length,
      width: 64,
      height: 32,
      uploadedById: adminId,
    });
    createdKeys.push(existingAsset.fileKey);

    await assert.rejects(
      () =>
        prepareRegisteredUpload(
          { buffer: pngBuffer, destination: "hero", adminUserId: adminId },
          { generateFileKey: () => existingKey },
        ),
      (error: unknown) => hasPrismaCode(error, "P2002"),
      "Duplicate fileKey must fail database insertion",
    );
    const preserved = await prisma.mediaAsset.findUnique({ where: { fileKey: existingKey } });
    assert.equal(preserved?.status, "UPLOADING");
    assert.equal(preserved?.fileId, null);
    assert.equal(preserved?.url, null);
    console.log("PASS: Simulated and real database failures preserve UPLOADING records");

    console.log("\n--- Test 5: Preparation persists consistent metadata and identity ---");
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
      const buffer = await makeImage(testCase.format, 48, 24);
      const destination: UploadDestination = "services";
      const folder = getUploadDestinationFolder(destination);

      const preparation = await prepareRegisteredUpload({
        buffer,
        destination,
        adminUserId: adminId,
        declaredMimeType: testCase.mimeType,
      });

      createdKeys.push(preparation.asset.fileKey);
      assert.equal(preparation.asset.status, "UPLOADING");
      assert.equal(preparation.asset.uploadedById, adminId);
      assert.equal(preparation.asset.fileId, null);
      assert.equal(preparation.asset.url, null);
      assert.equal(preparation.asset.expiresAt, null);
      assert.equal(preparation.validatedImage.mimeType, testCase.mimeType);
      assert.equal(preparation.validatedImage.width, 48);
      assert.equal(preparation.validatedImage.height, 24);
      assert.equal(preparation.validatedImage.sizeBytes, buffer.length);
      assert.ok(Buffer.isBuffer(preparation.validatedImage.buffer));

      assert.equal(preparation.fileKey, preparation.asset.fileKey);
      assert.equal(preparation.fileName, `${preparation.fileKey}.${testCase.ext}`);
      assert.equal(preparation.asset.fileName, preparation.fileName);
      assert.equal(preparation.folder, folder);
      assert.equal(preparation.filePath, `${folder}/${preparation.fileName}`);
      assert.equal(preparation.asset.filePath, preparation.filePath);
      assert.equal(preparation.destination, destination);
      assert.equal(preparation.uploadedById, adminId);
      assert.equal(preparation.providerParams.fileName, preparation.asset.fileName);
      assert.equal(preparation.providerParams.folder, folder);
      assert.equal(preparation.providerParams.file, preparation.validatedImage.buffer.toString("base64"));
      assert.equal(preparation.providerParams.useUniqueFileName, false);
      assert.equal(preparation.providerParams.overwriteFile, false);

      const persisted = await prisma.mediaAsset.findUnique({
        where: { fileKey: preparation.fileKey },
      });
      assert.equal(persisted?.fileName, preparation.fileName);
      assert.equal(persisted?.filePath, preparation.filePath);
      assert.equal(persisted?.mimeType, preparation.validatedImage.mimeType);
      assert.equal(persisted?.sizeBytes, preparation.validatedImage.sizeBytes);
      assert.equal(persisted?.width, preparation.validatedImage.width);
      assert.equal(persisted?.height, preparation.validatedImage.height);
    }

    console.log("PASS: Prepared PNG/JPEG/WebP uploads persist consistent UPLOADING identity and reusable provider params");

    console.log("\nAll Registered Upload Preparation tests passed.");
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
