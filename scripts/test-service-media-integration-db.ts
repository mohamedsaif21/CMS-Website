import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createDbTestHarness, sanitizeError } from "./db-test-harness";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function main() {
  const h = await createDbTestHarness();
  const {
    prisma,
    tracked,
    cleanupErrors,
    captureFingerprint,
    verifyTarget,
    createUser,
    createAsset,
    requireFileId,
    acquireMediaAssetAdvisoryLock,
    verifyMediaReferences,
    cleanup,
  } = h;

  await verifyTarget();
  const before = await captureFingerprint();
  const existingServiceIds = new Set(
    (await prisma.service.findMany({ select: { id: true } })).map((row) => row.id),
  );
  console.log("Pre-run fingerprint:", JSON.stringify(before));

  const runNamespace = randomUUID().slice(0, 12);
  const slugPrefix = `svc-int-${runNamespace}-`;
  const titlePrefix = `SvcIntegration ${runNamespace}`;

  const { createAdminService, updateAdminService, deleteAdminService } = await import(
    "../src/lib/services/repository"
  );
  const { createServiceSchema, updateServiceSchema } = await import(
    "../src/validations/service"
  );
  const { MediaAttachmentError } = await import(
    "../src/lib/media/media-attachment-guard"
  );
  const {
    ServiceHasEnquiriesError,
    ServiceMediaConflictError,
    ServiceNotFoundError,
  } = await import("../src/lib/services/errors");
  const { MediaReferenceVerificationError } = await import(
    "../src/lib/media/media-reference-verification"
  );

  let passedGroups = 0;
  function pass(label: string): void {
    passedGroups += 1;
    console.log(`PASS [${passedGroups}]: ${label}`);
  }

  const base = () => ({
    title: `${titlePrefix} ${randomUUID().slice(0, 8)}`,
    category: "Home Renovation" as const,
    shortDescription: "Short desc",
    fullDescription: "Full description",
    badgeLabel: "Badge",
    serviceInfo: [{ iconKey: "home" as const, label: "Info" }],
    deliverables: ["One"],
    sortOrder: 1,
    isActive: true,
  });

  let owner: { id: string };
  let other: { id: string };

  const uniqueSlug = (label: string) =>
    `${slugPrefix}${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${randomUUID().slice(0, 8)}`.slice(0, 80);

  async function makeService(
    label: string,
    imagePublicId?: string | null,
  ) {
    const service = await createAdminService(
      createServiceSchema.parse({
        ...base(),
        slug: uniqueSlug(label),
        ...(imagePublicId !== undefined ? { imagePublicId } : {}),
      }),
      owner.id,
    );
    tracked.serviceIds.add(service.id);
    return service;
  }

  async function createAttached(label: string) {
    const asset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
    });
    const service = await makeService(label, requireFileId(asset));
    const currentAsset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: asset.id },
    });
    assert.equal(currentAsset.status, "ATTACHED");
    assert.equal(currentAsset.expiresAt, null);
    assert.ok(currentAsset.url !== null);
    return {
      service,
      asset: currentAsset,
      fileId: requireFileId(currentAsset),
      url: currentAsset.url,
    };
  }

  async function createRawService(
    label: string,
    image: {
      imageUrl?: string | null;
      imagePublicId?: string | null;
      isActive?: boolean;
    } = {},
  ) {
    const service = await prisma.service.create({
      data: {
        title: `${titlePrefix} raw ${label}`,
        slug: uniqueSlug(`raw-${label}`),
        category: "Home Renovation",
        shortDescription: "Raw fixture",
        description: "Raw fixture",
        imageUrl: image.imageUrl ?? null,
        imagePublicId: image.imagePublicId ?? null,
        isActive: image.isActive ?? true,
      },
    });
    tracked.serviceIds.add(service.id);
    return service;
  }

  async function updateImage(id: string, imagePublicId: string | null) {
    return updateAdminService(
      id,
      updateServiceSchema.parse({ imagePublicId }),
      owner.id,
    );
  }

  async function getAsset(id: string) {
    return prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
  }

  async function getService(id: string) {
    return prisma.service.findUnique({ where: { id } });
  }

  function isControlledMediaError(error: unknown): boolean {
    if (error instanceof MediaAttachmentError) {
      return error.status === 409 && error.code === "SERVICE_MEDIA_CONFLICT";
    }
    return error instanceof ServiceMediaConflictError && error.status === 409;
  }

  let testFailure: unknown;
  try {
    if (process.env.SERVICE_MEDIA_TEST_ABORT_AFTER_COMMIT === "1") {
      await createAdminService(
        createServiceSchema.parse({
          ...base(),
          slug: `${slugPrefix}injected`,
          title: `${titlePrefix} injected untracked`,
        }),
        "00000000-0000-4000-8000-000000000000",
      );
      throw new Error("Injected unexpected failure after commit before fixture tracking");
    }

    owner = await createUser();
    other = await createUser();
    assert.equal(await prisma.siteSettings.count(), 0);

    const createdFree = await makeService("free-create");
    assert.equal(createdFree.image.src, "/images/admin-login-architecture.jpg");
    assert.equal(createdFree.imagePublicId, null);
    assert.equal(
      createServiceSchema.safeParse({ ...base(), imageUrl: "https://evil.example/x.png" }).success,
      false,
    );
    assert.equal(
      updateServiceSchema.safeParse({ imageUrl: "https://evil.example/x.png" }).success,
      false,
    );
    assert.deepEqual(await deleteAdminService(createdFree.id), {
      id: createdFree.id,
      deleted: true,
    });
    tracked.serviceIds.delete(createdFree.id);
    pass("image-free create/delete and client imageUrl rejection");

    const initial = await createAttached("initial");
    assert.equal(initial.service.image.src, initial.url);
    pass("valid attachment create with trusted derived URL");

    const wrongOwnerCreate = await createAsset({
      uploadedById: other.id,
      destination: "services",
      status: "PENDING",
    });
    await assert.rejects(
      () =>
        createAdminService(
          createServiceSchema.parse({
            ...base(),
            slug: uniqueSlug("bad-owner-create"),
            imagePublicId: requireFileId(wrongOwnerCreate),
          }),
          owner.id,
        ),
      (error: unknown) =>
        error instanceof MediaAttachmentError &&
        error.code === "SERVICE_MEDIA_NOT_FOUND" &&
        error.status === 404,
    );
    const wrongDestCreate = await createAsset({
      uploadedById: owner.id,
      destination: "hero",
      status: "PENDING",
    });
    const expiredCreate = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 60_000),
    });
    for (const candidate of [wrongDestCreate, expiredCreate]) {
      await assert.rejects(
        () =>
          createAdminService(
            createServiceSchema.parse({
              ...base(),
              slug: uniqueSlug("bad-state-create"),
              imagePublicId: requireFileId(candidate),
            }),
            owner.id,
          ),
        (error: unknown) => isControlledMediaError(error),
      );
      assert.deepEqual(await getAsset(candidate.id), candidate);
    }
    pass("create guard ownership, destination, and expiry rejections");

    const assetBeforeUnchanged = await getAsset(initial.asset.id);
    const updatedAlt = await updateAdminService(
      initial.service.id,
      updateServiceSchema.parse({ altText: "Updated alt" }),
      owner.id,
    );
    assert.equal(updatedAlt.imagePublicId, initial.fileId);
    assert.equal(updatedAlt.image.src, initial.url);
    assert.deepEqual(await getAsset(initial.asset.id), assetBeforeUnchanged);

    const sameId = await updateAdminService(
      initial.service.id,
      updateServiceSchema.parse({ imagePublicId: initial.fileId, title: `${titlePrefix} Renamed` }),
      owner.id,
    );
    assert.equal(sameId.imagePublicId, initial.fileId);
    assert.equal(sameId.image.src, initial.url);
    assert.deepEqual(await getAsset(initial.asset.id), assetBeforeUnchanged);
    pass("alt-only and same-ID updates never rewrite or release the asset");

    const replacementAsset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
    });
    const replaced = await updateImage(initial.service.id, requireFileId(replacementAsset));
    assert.equal(replaced.imagePublicId, requireFileId(replacementAsset));
    assert.equal(replaced.image.src, replacementAsset.url);
    const replacedRow = await getService(initial.service.id);
    assert.ok(replacedRow);
    assert.equal(replacedRow.imageUrl, replacementAsset.url);
    assert.equal(replacedRow.imagePublicId, requireFileId(replacementAsset));
    const oldAfterReplacement = await getAsset(initial.asset.id);
    assert.equal(oldAfterReplacement.status, "DELETE_PENDING");
    assert.equal(oldAfterReplacement.expiresAt, null);
    assert.equal(oldAfterReplacement.deletedAt, null);
    const replacementAttached = await getAsset(replacementAsset.id);
    assert.equal(replacementAttached.status, "ATTACHED");
    assert.equal(replacementAttached.expiresAt, null);

    const removed = await updateImage(initial.service.id, null);
    assert.equal(removed.imagePublicId, null);
    assert.equal(removed.image.src, "/images/admin-login-architecture.jpg");
    const removedRow = await getService(initial.service.id);
    assert.ok(removedRow);
    assert.equal(removedRow.imageUrl, null);
    assert.equal(removedRow.imagePublicId, null);
    const replacementAfterRemoval = await getAsset(replacementAsset.id);
    assert.equal(replacementAfterRemoval.status, "DELETE_PENDING");
    await updateImage(initial.service.id, null);
    assert.deepEqual(await getAsset(replacementAsset.id), replacementAfterRemoval);
    pass("replacement releases old media and removal clears both image columns idempotently");

    const deleteAsset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
    });
    await updateImage(initial.service.id, requireFileId(deleteAsset));
    const enquiry = await prisma.enquiry.create({
      data: {
        name: "Enquiry Guard",
        phone: "0000000000",
        message: `${titlePrefix} deletion guard enquiry`,
        serviceId: initial.service.id,
      },
    });
    tracked.enquiriesIds.add(enquiry.id);
    const beforeBlockedDeleteService = await getService(initial.service.id);
    const beforeBlockedDeleteAsset = await getAsset(deleteAsset.id);
    await assert.rejects(
      () => deleteAdminService(initial.service.id),
      (error: unknown) =>
        error instanceof ServiceHasEnquiriesError &&
        error.code === "SERVICE_HAS_ENQUIRIES" &&
        error.status === 409,
    );
    assert.deepEqual(await getService(initial.service.id), beforeBlockedDeleteService);
    assert.deepEqual(await getAsset(deleteAsset.id), beforeBlockedDeleteAsset);

    await prisma.enquiry.delete({ where: { id: enquiry.id } });
    tracked.enquiriesIds.delete(enquiry.id);
    assert.deepEqual(await deleteAdminService(initial.service.id), {
      id: initial.service.id,
      deleted: true,
    });
    assert.equal(await getService(initial.service.id), null);
    const afterDeleteAsset = await getAsset(deleteAsset.id);
    assert.equal(afterDeleteAsset.status, "DELETE_PENDING");
    assert.equal(afterDeleteAsset.expiresAt, null);
    pass("enquiry guard preserved and last media reference releases on Service deletion");

    const rollbackPair = await createAttached("rollback-pair");
    const foreignReplacement = await createAsset({
      uploadedById: other.id,
      destination: "services",
      status: "PENDING",
    });
    const wrongDestReplacement = await createAsset({
      uploadedById: owner.id,
      destination: "banners",
      status: "PENDING",
    });
    const expiredReplacement = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
      expiresAt: new Date(Date.now() - 1000),
    });
    const nonPendingReplacement = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "DELETE_PENDING",
      expiresAt: null,
    });

    for (const [candidate, expectedCode] of [
      [foreignReplacement, "SERVICE_MEDIA_NOT_FOUND"],
      [wrongDestReplacement, "SERVICE_MEDIA_CONFLICT"],
      [expiredReplacement, "SERVICE_MEDIA_CONFLICT"],
      [nonPendingReplacement, "SERVICE_MEDIA_CONFLICT"],
    ] as const) {
      const serviceBefore = await getService(rollbackPair.service.id);
      const oldBefore = await getAsset(rollbackPair.asset.id);
      const candidateBefore = await getAsset(candidate.id);
      await assert.rejects(
        () => updateImage(rollbackPair.service.id, requireFileId(candidate)),
        (error: unknown) =>
          error instanceof MediaAttachmentError &&
          error.code === expectedCode &&
          error.status === (expectedCode === "SERVICE_MEDIA_NOT_FOUND" ? 404 : 409),
      );
      assert.deepEqual(await getService(rollbackPair.service.id), serviceBefore);
      assert.deepEqual(await getAsset(rollbackPair.asset.id), oldBefore);
      assert.deepEqual(await getAsset(candidate.id), candidateBefore);
    }

    const missingCandidateBeforeService = await getService(rollbackPair.service.id);
    await assert.rejects(
      () => updateImage(rollbackPair.service.id, `missing-${randomUUID()}`),
      (error: unknown) =>
        error instanceof MediaAttachmentError &&
        error.code === "SERVICE_MEDIA_NOT_FOUND" &&
        error.status === 404,
    );
    assert.deepEqual(await getService(rollbackPair.service.id), missingCandidateBeforeService);
    pass("rejected replacements leave old and candidate assets completely unchanged");

    const lateFailurePair = await createAttached("late-rollback");
    const lateNewAsset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
    });
    const invalidReferenceUrl = `https://example.invalid/${"x".repeat(2100)}`;
    await prisma.service.update({
      where: { id: lateFailurePair.service.id },
      data: { imageUrl: invalidReferenceUrl },
    });
    await prisma.mediaAsset.update({
      where: { id: lateFailurePair.asset.id },
      data: { url: invalidReferenceUrl },
    });
    const serviceBeforeLateFailure = await getService(lateFailurePair.service.id);
    const oldBeforeLateFailure = await getAsset(lateFailurePair.asset.id);
    const newBeforeLateFailure = await getAsset(lateNewAsset.id);
    await assert.rejects(
      () => updateImage(lateFailurePair.service.id, requireFileId(lateNewAsset)),
      MediaReferenceVerificationError,
    );
    assert.deepEqual(await getService(lateFailurePair.service.id), serviceBeforeLateFailure);
    assert.deepEqual(await getAsset(lateFailurePair.asset.id), oldBeforeLateFailure);
    assert.deepEqual(await getAsset(lateNewAsset.id), newBeforeLateFailure);
    pass("late release failure rolls back Service update and new attachment including timestamps");

    const deleteRollbackPair = await createAttached("delete-rollback");
    await prisma.service.update({
      where: { id: deleteRollbackPair.service.id },
      data: { imageUrl: invalidReferenceUrl },
    });
    await prisma.mediaAsset.update({
      where: { id: deleteRollbackPair.asset.id },
      data: { url: invalidReferenceUrl },
    });
    const serviceBeforeDeleteFailure = await getService(deleteRollbackPair.service.id);
    const assetBeforeDeleteFailure = await getAsset(deleteRollbackPair.asset.id);
    await assert.rejects(
      () => deleteAdminService(deleteRollbackPair.service.id),
      MediaReferenceVerificationError,
    );
    assert.deepEqual(await getService(deleteRollbackPair.service.id), serviceBeforeDeleteFailure);
    assert.deepEqual(await getAsset(deleteRollbackPair.asset.id), assetBeforeDeleteFailure);
    pass("late release failure restores a deleted Service row and leaves asset metadata intact");

    const legacyPublicId = `legacy-${randomUUID()}`;
    const legacyUrl = `https://legacy.example/${runNamespace}.jpg`;
    const legacyService = await createRawService("legacy-replace", {
      imagePublicId: legacyPublicId,
      imageUrl: legacyUrl,
    });
    const legacyReplacement = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
    });
    const legacyUpdated = await updateImage(legacyService.id, requireFileId(legacyReplacement));
    assert.equal(legacyUpdated.imagePublicId, requireFileId(legacyReplacement));
    assert.equal(legacyUpdated.image.src, legacyReplacement.url);
    assert.equal(
      await prisma.mediaAsset.count({
        where: { OR: [{ fileId: legacyPublicId }, { url: legacyUrl }] },
      }),
      0,
    );

    const urlOnlyLegacy = await createRawService("legacy-url-only", {
      imagePublicId: null,
      imageUrl: "/images/legacy-local.png",
    });
    await updateImage(urlOnlyLegacy.id, null);
    const urlOnlyAfter = await getService(urlOnlyLegacy.id);
    assert.ok(urlOnlyAfter);
    assert.equal(urlOnlyAfter.imageUrl, null);
    assert.equal(urlOnlyAfter.imagePublicId, null);

    const legacyDeleteId = `legacy-delete-${randomUUID()}`;
    const legacyDeleteUrl = `https://legacy.example/${randomUUID()}.png`;
    const legacyDeleteService = await createRawService("legacy-delete", {
      imagePublicId: legacyDeleteId,
      imageUrl: legacyDeleteUrl,
    });
    await deleteAdminService(legacyDeleteService.id);
    assert.equal(await getService(legacyDeleteService.id), null);
    assert.equal(
      await prisma.mediaAsset.count({
        where: { OR: [{ fileId: legacyDeleteId }, { url: legacyDeleteUrl }] },
      }),
      0,
    );
    pass("unregistered legacy public IDs and URL-only images never enter provider deletion queue");

    const expiringPair = await createAttached("expiring-target");
    const expiringAsset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 200),
    });
    const expiringBefore = await getAsset(expiringAsset.id);
    const expiringTargetBefore = await getAsset(expiringPair.asset.id);
    const expiringServiceBefore = await getService(expiringPair.service.id);
    let signalLockAcquired!: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      signalLockAcquired = resolve;
    });
    const lockHolder = prisma.$transaction(async (tx) => {
      await acquireMediaAssetAdvisoryLock(tx, expiringAsset.id);
      signalLockAcquired();
      await sleep(450);
    });
    await lockAcquired;
    let replacementSettled = false;
    const expiringAttempt = updateImage(
      expiringPair.service.id,
      requireFileId(expiringAsset),
    ).finally(() => {
      replacementSettled = true;
    });
    await sleep(50);
    assert.equal(replacementSettled, false);
    await lockHolder;
    await assert.rejects(expiringAttempt, (error: unknown) => isControlledMediaError(error));
    assert.deepEqual(await getAsset(expiringAsset.id), expiringBefore);
    assert.deepEqual(await getAsset(expiringPair.asset.id), expiringTargetBefore);
    assert.deepEqual(await getService(expiringPair.service.id), expiringServiceBefore);

    const staleExpiryPair = await createAttached("stale-old-expiry");
    await prisma.mediaAsset.update({
      where: { id: staleExpiryPair.asset.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await updateImage(staleExpiryPair.service.id, null);
    const staleExpiryAfter = await getAsset(staleExpiryPair.asset.id);
    assert.equal(staleExpiryAfter.status, "DELETE_PENDING");
    assert.equal(staleExpiryAfter.expiresAt, null);
    pass("expiry checked after lock wait and stale expiry on old ATTACHED media does not block release");

    const sharedPair = await createAttached("shared-owner");
    const sharedPeer = await createRawService("shared-peer", {
      imagePublicId: sharedPair.fileId,
      imageUrl: sharedPair.url,
    });
    const sharedBefore = await getAsset(sharedPair.asset.id);
    await updateImage(sharedPair.service.id, null);
    assert.deepEqual(await getAsset(sharedPair.asset.id), sharedBefore);
    await updateImage(sharedPeer.id, null);
    assert.equal((await getAsset(sharedPair.asset.id)).status, "DELETE_PENDING");
    pass("shared Service references stay ATTACHED until the last reference is removed");

    type ReferenceKind =
      | "SiteContent"
      | "Banner"
      | "Service"
      | "Project"
      | "ProjectImage"
      | "Blog"
      | "SiteSettings";
    const referenceKinds: ReferenceKind[] = [
      "SiteContent",
      "Banner",
      "Service",
      "Project",
      "ProjectImage",
      "Blog",
      "SiteSettings",
    ];

    async function addExternalReference(
      kind: ReferenceKind,
      fileId: string,
      url: string,
    ): Promise<() => Promise<void>> {
      if (kind === "SiteContent") {
        const row = await prisma.siteContent.create({
          data: {
            sectionKey: `b1-${randomUUID()}`,
            title: "B1 reference",
            imagePublicId: null,
            imageUrl: url,
            isActive: false,
          },
        });
        tracked.siteContentIds.add(row.id);
        return async () => {
          await prisma.siteContent.delete({ where: { id: row.id } });
        };
      }
      if (kind === "Banner") {
        const row = await prisma.banner.create({
          data: {
            title: "B1 reference",
            description: "B1",
            imagePublicId: fileId,
            imageUrl: url,
            altText: "B1",
            isActive: false,
          },
        });
        tracked.bannerIds.add(row.id);
        return async () => {
          await prisma.banner.delete({ where: { id: row.id } });
        };
      }
      if (kind === "Service") {
        const row = await createRawService("seven-ref", {
          imagePublicId: fileId,
          imageUrl: url,
          isActive: false,
        });
        return async () => {
          await prisma.service.delete({ where: { id: row.id } });
        };
      }
      if (kind === "Project") {
        const row = await prisma.project.create({
          data: {
            title: "B1 project",
            slug: uniqueSlug("project"),
            description: "B1 project",
            coverImagePublicId: fileId,
            coverImageUrl: url,
            isActive: false,
          },
        });
        tracked.projectIds.add(row.id);
        return async () => {
          await prisma.project.delete({ where: { id: row.id } });
        };
      }
      if (kind === "ProjectImage") {
        const parent = await prisma.project.create({
          data: {
            title: "B1 parent project",
            slug: uniqueSlug("project-parent"),
            description: "B1 parent",
          },
        });
        tracked.projectIds.add(parent.id);
        const row = await prisma.projectImage.create({
          data: {
            projectId: parent.id,
            imagePublicId: fileId,
            imageUrl: url,
            altText: "B1",
          },
        });
        tracked.projectImageIds.add(row.id);
        return async () => {
          await prisma.projectImage.delete({ where: { id: row.id } });
        };
      }
      if (kind === "Blog") {
        const row = await prisma.blog.create({
          data: {
            title: "B1 blog",
            slug: uniqueSlug("blog"),
            excerpt: "B1",
            content: "B1 content",
            imagePublicId: fileId,
            imageUrl: url,
            isPublished: false,
          },
        });
        tracked.blogIds.add(row.id);
        return async () => {
          await prisma.blog.delete({ where: { id: row.id } });
        };
      }
      assert.equal(await prisma.siteSettings.count(), 0);
      const row = await prisma.siteSettings.create({
        data: {
          id: 1,
          businessName: "B1",
          phone: "",
          whatsappNumber: "",
          email: "",
          address: "",
          logoPublicId: fileId,
          logoUrl: url,
        },
      });
      tracked.siteSettingsIds.add(row.id);
      return async () => {
        await prisma.siteSettings.delete({ where: { id: row.id } });
      };
    }

    for (const kind of referenceKinds) {
      const target = await createAttached(`seven-${kind}`);
      const removeExternal = await addExternalReference(kind, target.fileId, target.url);
      const attachedBefore = await getAsset(target.asset.id);
      await updateImage(target.service.id, null);
      assert.deepEqual(await getAsset(target.asset.id), attachedBefore);
      await removeExternal();

      const secondTarget = await createRawService(`seven-second-${kind}`, {
        imagePublicId: target.fileId,
        imageUrl: target.url,
      });
      await updateImage(secondTarget.id, null);
      assert.equal((await getAsset(target.asset.id)).status, "DELETE_PENDING");
      const finalReferences = await prisma.$transaction((tx) =>
        verifyMediaReferences(tx, { fileId: target.fileId, url: target.url }),
      );
      assert.equal(finalReferences.totalMatchingRecords, 0);
    }
    assert.equal(await prisma.siteSettings.count(), 0);
    pass("all seven CMS reference tables preserve shared media and permit release at zero refs");

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-shared-remove");
      const peer = await createRawService("race-shared-peer", {
        imagePublicId: pair.fileId,
        imageUrl: pair.url,
      });
      await Promise.all([updateImage(pair.service.id, null), updateImage(peer.id, null)]);
      assert.equal((await getService(pair.service.id))?.imagePublicId, null);
      assert.equal((await getService(peer.id))?.imagePublicId, null);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
    }

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-mixed-shared");
      const peer = await createRawService("race-mixed-peer", {
        imagePublicId: pair.fileId,
        imageUrl: pair.url,
      });
      await Promise.all([
        updateImage(pair.service.id, null),
        deleteAdminService(peer.id),
      ]);
      assert.equal((await getService(pair.service.id))?.imagePublicId, null);
      assert.equal(await getService(peer.id), null);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
    }

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-shared-replace");
      const peer = await createRawService("race-replace-peer", {
        imagePublicId: pair.fileId,
        imageUrl: pair.url,
      });
      const next = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      await Promise.all([
        updateImage(pair.service.id, requireFileId(next)),
        updateImage(peer.id, null),
      ]);
      const current = await getService(pair.service.id);
      assert.equal(current?.imagePublicId, requireFileId(next));
      assert.equal(current?.imageUrl, next.url);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
      assert.equal((await getAsset(next.id)).status, "ATTACHED");
    }
    pass("concurrent shared removals, deletions, and replacements release only after last ref");

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-double-replace");
      const candidateA = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      const candidateB = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      await Promise.all([
        updateImage(pair.service.id, requireFileId(candidateA)),
        updateImage(pair.service.id, requireFileId(candidateB)),
      ]);
      const current = await getService(pair.service.id);
      assert.ok(current);
      assert.ok(
        current.imagePublicId === requireFileId(candidateA) ||
          current.imagePublicId === requireFileId(candidateB),
      );
      const winner = current.imagePublicId === requireFileId(candidateA) ? candidateA : candidateB;
      const loser = winner.id === candidateA.id ? candidateB : candidateA;
      assert.equal(current.imageUrl, winner.url);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
      assert.equal((await getAsset(winner.id)).status, "ATTACHED");
      assert.equal((await getAsset(loser.id)).status, "DELETE_PENDING");
    }

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-remove-replace");
      const candidate = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      await Promise.all([
        updateImage(pair.service.id, null),
        updateImage(pair.service.id, requireFileId(candidate)),
      ]);
      const current = await getService(pair.service.id);
      assert.ok(current);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
      const candidateAfter = await getAsset(candidate.id);
      if (current.imagePublicId === null) {
        assert.equal(current.imageUrl, null);
        assert.equal(candidateAfter.status, "DELETE_PENDING");
      } else {
        assert.equal(current.imagePublicId, requireFileId(candidate));
        assert.equal(current.imageUrl, candidate.url);
        assert.equal(candidateAfter.status, "ATTACHED");
      }
    }
    pass("concurrent same-Service replacements and removal races linearize atomically");

    for (let round = 0; round < 6; round += 1) {
      const targetA = await makeService("race-new-a");
      const targetB = await makeService("race-new-b");
      const targetABefore = await getService(targetA.id);
      const targetBBefore = await getService(targetB.id);
      const candidate = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      const results = await Promise.allSettled([
        updateImage(targetA.id, requireFileId(candidate)),
        updateImage(targetB.id, requireFileId(candidate)),
      ]);
      const fulfilled = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      const reason = (rejected[0] as PromiseRejectedResult).reason;
      assert.ok(reason instanceof MediaAttachmentError);
      assert.equal(reason.code, "SERVICE_MEDIA_CONFLICT");
      assert.equal(reason.status, 409);

      const afterA = await getService(targetA.id);
      const afterB = await getService(targetB.id);
      const winners = [afterA, afterB].filter(
        (row) => row?.imagePublicId === requireFileId(candidate),
      );
      assert.equal(winners.length, 1);
      assert.equal(winners[0]?.imageUrl, candidate.url);
      const loserRow = winners[0]?.id === targetA.id ? afterB : afterA;
      const loserBefore = winners[0]?.id === targetA.id ? targetBBefore : targetABefore;
      assert.deepEqual(loserRow, loserBefore);
      assert.equal((await getAsset(candidate.id)).status, "ATTACHED");
    }

    for (let round = 0; round < 4; round += 1) {
      const candidate = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      const results = await Promise.allSettled([
        createAdminService(
          createServiceSchema.parse({
            ...base(),
            slug: uniqueSlug("concurrent-create-a"),
            imagePublicId: requireFileId(candidate),
          }),
          owner.id,
        ),
        createAdminService(
          createServiceSchema.parse({
            ...base(),
            slug: uniqueSlug("concurrent-create-b"),
            imagePublicId: requireFileId(candidate),
          }),
          owner.id,
        ),
      ]);
      const rows = await prisma.service.findMany({
        where: { imagePublicId: requireFileId(candidate) },
      });
      for (const row of rows) tracked.serviceIds.add(row.id);
      assert.equal(rows.length, 1);
      const fulfilled = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof MediaAttachmentError);
      assert.equal((await getAsset(candidate.id)).status, "ATTACHED");
    }
    pass("concurrent attachment conflicts are controlled MediaAttachmentError responses");

    for (let round = 0; round < 8; round += 1) {
      const pair = await createAttached("race-media-update-delete");
      const results = await Promise.allSettled([
        updateAdminService(
          pair.service.id,
          updateServiceSchema.parse({ title: `${titlePrefix} concurrent kept` }),
          owner.id,
        ),
        deleteAdminService(pair.service.id),
      ]);
      assert.equal(results[1].status, "fulfilled");
      if (results[0].status === "rejected") {
        assert.ok(results[0].reason instanceof ServiceNotFoundError);
      }
      assert.equal(await getService(pair.service.id), null);
      assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
    }

    for (let round = 0; round < 12; round += 1) {
      const free = await makeService("race-free-attach-delete");
      const candidate = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      const results = await Promise.allSettled([
        updateImage(free.id, requireFileId(candidate)),
        deleteAdminService(free.id),
      ]);
      assert.equal(results[1].status, "fulfilled");
      assert.equal(await getService(free.id), null);
      if (results[0].status === "fulfilled") {
        assert.equal((await getAsset(candidate.id)).status, "DELETE_PENDING");
      } else {
        assert.ok(results[0].reason instanceof ServiceNotFoundError);
        assert.equal((await getAsset(candidate.id)).status, "PENDING");
      }
    }
    pass("concurrent update/delete races preserve references and never orphan an ATTACHED row");

    for (let round = 0; round < 6; round += 1) {
      const pair = await createAttached("race-enquiry-delete");
      const [enquiryResult, deleteResult] = await Promise.allSettled([
        prisma.enquiry.create({
          data: {
            name: "Concurrent Enquiry",
            phone: "0000000000",
            message: `${titlePrefix} concurrent enquiry ${round}`,
            serviceId: pair.service.id,
          },
        }),
        deleteAdminService(pair.service.id),
      ]);
      if (enquiryResult.status === "fulfilled") {
        tracked.enquiriesIds.add(enquiryResult.value.id);
      }
      if (deleteResult.status === "fulfilled") {
        assert.equal(enquiryResult.status, "rejected");
        assert.equal(await getService(pair.service.id), null);
        assert.equal((await getAsset(pair.asset.id)).status, "DELETE_PENDING");
      } else {
        assert.ok(deleteResult.reason instanceof ServiceHasEnquiriesError);
        assert.equal(enquiryResult.status, "fulfilled");
        const surviving = await getService(pair.service.id);
        assert.ok(surviving);
        assert.equal(surviving.imagePublicId, pair.fileId);
        assert.equal((await getAsset(pair.asset.id)).status, "ATTACHED");
      }
    }
    pass("concurrent enquiry creation and Service deletion preserve enquiry guard and asset state");
  } catch (error) {
    testFailure = error;
  }

  const cleanupFailures: unknown[] = [];
  try {
    const committedByNamespace = await prisma.service.findMany({
      where: {
        OR: [{ slug: { startsWith: slugPrefix } }, { title: { startsWith: titlePrefix } }],
      },
      select: { id: true },
    });
    for (const row of committedByNamespace) {
      if (!existingServiceIds.has(row.id)) {
        tracked.serviceIds.add(row.id);
      }
    }
    await cleanup();
  } catch (error) {
    cleanupFailures.push(error);
  }

  try {
    const after = await captureFingerprint();
    console.log("Post-run fingerprint:", JSON.stringify(after));
    assert.deepEqual(after, before, "fingerprint mismatch (including after failure path)");
    assert.equal(await prisma.service.count({ where: { id: { in: [...tracked.serviceIds] } } }), 0);
    assert.equal(await prisma.user.count({ where: { id: { in: [...tracked.userIds] } } }), 0);
    assert.equal(await prisma.mediaAsset.count({ where: { id: { in: [...tracked.mediaAssetIds] } } }), 0);
    assert.equal(await prisma.enquiry.count({ where: { id: { in: [...tracked.enquiriesIds] } } }), 0);
    assert.equal(await prisma.siteSettings.count(), 0);
    console.log("Cleanup verified: exact tracked fixtures removed; fingerprint restored.");
  } catch (error) {
    cleanupFailures.push(error);
  }

  if (cleanupErrors.length > 0) {
    cleanupFailures.push(new Error(cleanupErrors.join("; ")));
  }
  await prisma.$disconnect();
  if (testFailure) throw testFailure;
  if (cleanupFailures.length > 0) {
    throw new Error(cleanupFailures.map(sanitizeError).join("; "));
  }
  console.log(`SUMMARY: ${passedGroups} service/media integration groups passed.`);
}

main().catch(async (e) => {
  console.error("ERROR:", sanitizeError(e));
  process.exit(1);
});
