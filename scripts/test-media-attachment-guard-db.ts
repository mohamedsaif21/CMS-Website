import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  createDbTestHarness,
  sanitizeError,
  type AssetDestination,
  type AssetFixture,
} from "./db-test-harness";

async function main() {
  const {
    prisma,
    MediaAttachmentError,
    attachRegisteredMedia,
    verifyMediaReferences,
    SYNTHETIC_CONFIG,
    tracked,
    cleanupErrors,
    captureFingerprint,
    verifyTarget,
    createUser,
    createService,
    createAsset,
    requireFileId,
    inputFor,
    runSerializable,
    expectPreservedFailure,
    cleanup,
  } = await createDbTestHarness();

  const before = await (async () => {
    await verifyTarget();
    return captureFingerprint();
  })();
  console.log("Pre-run fingerprint:", JSON.stringify(before));

  try {
    const owner = await createUser();
    const otherOwner = await createUser();

    const validService = await createService();
    const validAsset = await createAsset({ uploadedById: owner.id });
    const validInput = inputFor(validAsset, owner.id);
    const validBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: validAsset.id } });

    const attached = await runSerializable(async (tx) => {
      const result = await attachRegisteredMedia(tx, validInput);
      await tx.service.update({
        where: { id: validService.id },
        data: { imageUrl: result.url, imagePublicId: result.fileId },
      });
      return result;
    });
    assert.equal(attached.status, "ATTACHED");
    assert.equal(attached.expiresAt, null);
    assert.equal(attached.id, validBefore.id);
    assert.equal(attached.fileKey, validBefore.fileKey);
    assert.equal(attached.fileName, validBefore.fileName);
    assert.equal(attached.filePath, validBefore.filePath);
    assert.equal(attached.destination, validBefore.destination);
    assert.equal(attached.mimeType, validBefore.mimeType);
    assert.equal(attached.sizeBytes, validBefore.sizeBytes);
    assert.equal(attached.width, validBefore.width);
    assert.equal(attached.height, validBefore.height);
    assert.equal(attached.uploadedById, owner.id);
    assert.equal(attached.fileId, requireFileId(validBefore));
    assert.equal(attached.url, validBefore.url);

    const committedAsset = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: validAsset.id } });
    assert.equal(committedAsset.status, "ATTACHED");
    assert.equal(committedAsset.expiresAt, null);
    assert.equal(committedAsset.updatedAt.getTime() >= validBefore.updatedAt.getTime(), true);

    const committedService = await prisma.service.findUniqueOrThrow({ where: { id: validService.id } });
    assert.equal(committedService.imageUrl, attached.url);
    assert.equal(committedService.imagePublicId, attached.fileId);

    const committedReferences = await runSerializable((tx) =>
      verifyMediaReferences(tx, { fileId: attached.fileId, url: attached.url }),
    );
    assert.equal(committedReferences.counts.Service, 1);
    assert.equal(committedReferences.totalMatchingRecords, 1);
    console.log("PASS: valid attachment with Service reference in same Serializable transaction");

    const uniformMessage = "Registered media asset not found";
    await expectPreservedFailure(
      "missing fileId",
      validBefore,
      { ...validInput, fileId: `ik_g_db_missing_${randomUUID()}` },
      "SERVICE_MEDIA_NOT_FOUND",
      404,
      uniformMessage,
    );

    const wrongOwnerAsset = await createAsset({ uploadedById: owner.id });
    await expectPreservedFailure(
      "wrong owner",
      wrongOwnerAsset,
      { ...inputFor(wrongOwnerAsset, owner.id), actorUserId: otherOwner.id },
      "SERVICE_MEDIA_NOT_FOUND",
      404,
      uniformMessage,
    );

    const nullOwnerAsset = await createAsset({ uploadedById: null });
    await expectPreservedFailure(
      "null owner",
      nullOwnerAsset,
      inputFor(nullOwnerAsset, owner.id),
      "SERVICE_MEDIA_NOT_FOUND",
      404,
      uniformMessage,
    );
    console.log("PASS: uniform ownership 404s (missing, wrong owner, null owner)");

    const destinationAsset = await createAsset({ uploadedById: owner.id });
    await expectPreservedFailure(
      "incorrect destination",
      destinationAsset,
      { ...inputFor(destinationAsset, owner.id), destination: "hero" },
      "SERVICE_MEDIA_CONFLICT",
      409,
    );

    const heroAsset = await createAsset({ destination: "hero", uploadedById: owner.id });
    await expectPreservedFailure(
      "incorrect destination reverse",
      heroAsset,
      inputFor(heroAsset, owner.id, "services"),
      "SERVICE_MEDIA_CONFLICT",
      409,
    );
    console.log("PASS: incorrect destination conflicts");

    for (const status of ["UPLOADING", "ATTACHED", "DELETE_PENDING", "DELETING", "DELETED"] as const) {
      const statusAsset = await createAsset({
        status,
        expiresAt: status === "ATTACHED" ? null : new Date(Date.now() + 3_600_000),
        deletedAt: status === "DELETED" ? new Date() : null,
        uploadedById: owner.id,
      });
      await expectPreservedFailure(
        `status:${status}`,
        statusAsset,
        inputFor(statusAsset, owner.id),
        "SERVICE_MEDIA_CONFLICT",
        409,
      );
    }
    console.log("PASS: every non-PENDING status rejected");

    const nullExpiryAsset = await createAsset({ expiresAt: null, uploadedById: owner.id });
    await expectPreservedFailure(
      "null expiry",
      nullExpiryAsset,
      inputFor(nullExpiryAsset, owner.id),
      "SERVICE_MEDIA_CONFLICT",
      409,
    );

    const expiredAsset = await createAsset({
      expiresAt: new Date(Date.now() - 60_000),
      uploadedById: owner.id,
    });
    await expectPreservedFailure(
      "expired timestamp",
      expiredAsset,
      inputFor(expiredAsset, owner.id),
      "SERVICE_MEDIA_CONFLICT",
      409,
      "Registered media asset has expired",
    );
    console.log("PASS: null and expired timestamps rejected");

    const deletionClaims: {
      label: string;
      patch: Partial<AssetFixture>;
    }[] = [
      { label: "deleteAttempts", patch: { deleteAttempts: 1 } },
      { label: "lastDeleteAttemptAt", patch: { lastDeleteAttemptAt: new Date() } },
      { label: "deletionClaimId", patch: { deletionClaimId: randomUUID() } },
      { label: "deletionClaimedAt", patch: { deletionClaimedAt: new Date() } },
      {
        label: "deletedAt",
        patch: { status: "DELETED", deletedAt: new Date(), expiresAt: null },
      },
    ];
    for (const { label, patch } of deletionClaims) {
      const claimAsset = await createAsset({ ...patch, uploadedById: owner.id });
      await expectPreservedFailure(
        `deletion claim:${label}`,
        claimAsset,
        inputFor(claimAsset, owner.id),
        "SERVICE_MEDIA_CONFLICT",
        409,
      );
    }
    console.log("PASS: deletion claims rejected");

    const invalidIdentityCases: {
      label: string;
      make: () => Promise<ReturnType<typeof createAsset> extends Promise<infer R> ? R : never>;
    }[] = [
      {
        label: "fileName",
        make: async () => {
          const fileKey = randomUUID();
          return createAsset({ fileKey, fileName: `${fileKey}.jpg`, uploadedById: owner.id });
        },
      },
      {
        label: "filePath",
        make: async () => createAsset({
          filePath: "/clients/other/services/x.png",
          uploadedById: owner.id,
        }),
      },
      {
        label: "destinationPath",
        make: async () => {
          const fileKey = randomUUID();
          return createAsset({
            fileKey,
            filePath: `/clients/kavis-construction/hero/${fileKey}.png`,
            uploadedById: owner.id,
          });
        },
      },
      {
        label: "url",
        make: async () => createAsset({
          url: "https://evil.example/x.png",
          uploadedById: owner.id,
        }),
      },
      {
        label: "urlQuery",
        make: async () => {
          const fileKey = randomUUID();
          return createAsset({
            fileKey,
            url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${fileKey}.png?updatedAt=1700000000000&extra=1`,
            uploadedById: owner.id,
          });
        },
      },
      {
        label: "mimeType",
        make: async () => createAsset({ mimeType: "image/gif", uploadedById: owner.id }),
      },
    ];
    for (const { label, make } of invalidIdentityCases) {
      const invalidAsset = await make();
      await expectPreservedFailure(
        `invalid identity:${label}`,
        invalidAsset,
        inputFor(invalidAsset, owner.id),
        "SERVICE_MEDIA_CONFLICT",
        409,
        "Registered media asset failed strict identity validation",
      );
    }
    console.log("PASS: invalid identity rejected");

    const referencedAsset = await createAsset({ uploadedById: owner.id });
    const reference = await prisma.siteContent.create({
      data: {
        sectionKey: `attachment-guard-${randomUUID()}`,
        title: "Attachment Guard Reference",
        imagePublicId: requireFileId(referencedAsset),
        imageUrl: referencedAsset.url,
      },
    });
    tracked.siteContentIds.add(reference.id);
    const referenceError = await expectPreservedFailure(
      "existing CMS reference",
      referencedAsset,
      inputFor(referencedAsset, owner.id),
      "SERVICE_MEDIA_CONFLICT",
      409,
    );
    assert.equal(referenceError.referenceResult?.counts.SiteContent, 1);
    assert.equal(referenceError.referenceResult?.totalMatchingRecords, 1);
    console.log("PASS: existing CMS reference conflict detected");

    const rollbackService = await createService();
    const rollbackAsset = await createAsset({ uploadedById: owner.id });
    const rollbackBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: rollbackAsset.id } });
    await assert.rejects(
      () =>
        runSerializable(async (tx) => {
          const result = await attachRegisteredMedia(tx, inputFor(rollbackAsset, owner.id));
          assert.equal(result.status, "ATTACHED");
          await tx.service.update({
            where: { id: rollbackService.id },
            data: { imageUrl: result.url, imagePublicId: result.fileId },
          });
          throw new Error("post-CAS-rollback-probe");
        }),
      /post-CAS-rollback-probe/,
    );
    const rollbackAfter = await prisma.mediaAsset.findUnique({ where: { id: rollbackAsset.id } });
    assert.deepEqual(rollbackAfter, rollbackBefore);
    const rollbackServiceAfter = await prisma.service.findUniqueOrThrow({
      where: { id: rollbackService.id },
    });
    assert.equal(rollbackServiceAfter.imageUrl, null);
    assert.equal(rollbackServiceAfter.imagePublicId, null);
    const rollbackReferences = await runSerializable((tx) =>
      verifyMediaReferences(tx, {
        fileId: requireFileId(rollbackBefore),
        url: rollbackBefore.url as string,
      }),
    );
    assert.equal(rollbackReferences.totalMatchingRecords, 0);
    console.log("PASS: post-CAS rollback in real Serializable transaction");

    const raceService = await createService();
    const raceAsset = await createAsset({ uploadedById: owner.id });
    const raceAttempt = () =>
      runSerializable(async (tx) => {
        const result = await attachRegisteredMedia(tx, inputFor(raceAsset, owner.id));
        await tx.service.update({
          where: { id: raceService.id },
          data: { imageUrl: result.url, imagePublicId: result.fileId },
        });
        return result;
      });
    const outcomes = await Promise.allSettled([raceAttempt(), raceAttempt()]);
    const winners = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const losers = outcomes.filter((outcome) => outcome.status === "rejected");
    assert.equal(winners.length, 1);
    assert.equal(losers.length, 1);
    assert.ok(losers[0].status === "rejected");
    assert.ok(losers[0].reason instanceof MediaAttachmentError);
    assert.equal(losers[0].reason.code, "SERVICE_MEDIA_CONFLICT");
    assert.equal(losers[0].reason.status, 409);
    const raceAssetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: raceAsset.id } });
    assert.equal(raceAssetAfter.status, "ATTACHED");
    assert.equal(raceAssetAfter.expiresAt, null);
    const raceReferences = await runSerializable((tx) =>
      verifyMediaReferences(tx, {
        fileId: requireFileId(raceAssetAfter),
        url: raceAssetAfter.url as string,
      }),
    );
    assert.equal(raceReferences.counts.Service, 1);
    assert.equal(raceReferences.totalMatchingRecords, 1);
    console.log("PASS: concurrent Serializable attachment produces one winner and one 409 conflict");

    console.log("All database-backed attachment guard tests passed.");
  } finally {
    await cleanup();
    const after = await captureFingerprint();
    assert.deepEqual(after, before, "database fingerprint differs from pre-run baseline");
    console.log("Post-run fingerprint:", JSON.stringify(after));
    assert.equal(cleanupErrors.length, 0, `cleanup errors: ${cleanupErrors.join("; ")}`);
    console.log(
      "Cleanup verified:",
      `users=${tracked.userIds.size}, services=${tracked.serviceIds.size}, siteContent=${tracked.siteContentIds.size}, mediaAssets=${tracked.mediaAssetIds.size}`,
    );
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error("ERROR:", sanitizeError(error));
  process.exitCode = 1;
});
