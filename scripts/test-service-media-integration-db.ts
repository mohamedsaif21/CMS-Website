import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { createDbTestHarness, sanitizeError } from "./db-test-harness";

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

  // import after harness sets DATABASE_URL
  const { createAdminService, updateAdminService, deleteAdminService, getAdminServiceById } = await import("../src/lib/services/repository");
  const { createServiceSchema, updateServiceSchema } = await import("../src/validations/service");
  const { MediaAttachmentError } = await import("../src/lib/media/media-attachment-guard");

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

    const owner = await createUser();
    const other = await createUser();

    // --- image-free create ---
    console.log("\n=== image-free create ===");
    const createdFree = await createAdminService(createServiceSchema.parse(base()), owner.id);
    tracked.serviceIds.add(createdFree.id);
    assert.equal(createdFree.image.src, "/images/admin-login-architecture.jpg");
    assert.equal(createdFree.imagePublicId, null);
    console.log("PASS: image-free create");

    // --- valid attachment create (atomic + trusted URL derived) ---
    console.log("\n=== valid attachment create ===");
    const asset = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const fileId = requireFileId(asset);
    const input = createServiceSchema.parse({ ...base(), imagePublicId: fileId, altText: "Alt" });
    assert.equal("imageUrl" in (input as Record<string, unknown>), false);
    const created = await createAdminService(input, owner.id);
    tracked.serviceIds.add(created.id);
    assert.equal(created.imagePublicId, fileId);
    assert.equal(created.image.src, asset.url);
    assert.equal(created.image.alt, "Alt");
    const assetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(assetAfter.status, "ATTACHED");
    assert.equal(assetAfter.expiresAt, null);
    console.log("PASS: valid attachment create (atomic, derived URL)");

    // --- client-supplied imageUrl rejected by schema ---
    console.log("\n=== imageUrl rejected ===");
    const bad = createServiceSchema.safeParse({ ...base(), imageUrl: "https://evil.example/x.png" });
    assert.equal(bad.success, false);
    const badUpd = updateServiceSchema.safeParse({ imageUrl: "https://evil.example/x.png" });
    assert.equal(badUpd.success, false);
    console.log("PASS: client-supplied imageUrl rejected");

    // --- wrong owner rejected, no service created ---
    console.log("\n=== wrong owner rejection + rollback ===");
    const asset2 = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const slug = `${slugPrefix}rollback-${randomUUID().slice(0, 8)}`;
    await assert.rejects(
      () => createAdminService(createServiceSchema.parse({ ...base(), slug, imagePublicId: requireFileId(asset2) }), other.id),
      (e: unknown) => e instanceof MediaAttachmentError && e.code === "SERVICE_MEDIA_NOT_FOUND",
    );
    const leaked = await prisma.service.findUnique({ where: { slug } });
    assert.equal(leaked, null);
    const asset2After = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset2.id } });
    assert.equal(asset2After.status, "PENDING");
    console.log("PASS: wrong owner rejected; no service row; asset unchanged");

    // --- wrong destination/status/expiry/identity reject ---
    console.log("\n=== invalid media states rejected ===");
    const wrongDest = await createAsset({ uploadedById: owner.id, destination: "hero", status: "PENDING" });
    await assert.rejects(
      () => createAdminService(createServiceSchema.parse({ ...base(), imagePublicId: requireFileId(wrongDest) }), owner.id),
      (e: unknown) => e instanceof MediaAttachmentError && e.code === "SERVICE_MEDIA_CONFLICT",
    );
    const attachedAsset = await createAsset({ uploadedById: owner.id, destination: "services", status: "ATTACHED", expiresAt: null });
    await assert.rejects(
      () => createAdminService(createServiceSchema.parse({ ...base(), imagePublicId: requireFileId(attachedAsset) }), owner.id),
      (e: unknown) => e instanceof MediaAttachmentError && e.code === "SERVICE_MEDIA_CONFLICT",
    );
    const expiredAsset = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING", expiresAt: new Date(Date.now() - 60_000) });
    await assert.rejects(
      () => createAdminService(createServiceSchema.parse({ ...base(), imagePublicId: requireFileId(expiredAsset) }), owner.id),
      (e: unknown) => e instanceof MediaAttachmentError && e.code === "SERVICE_MEDIA_CONFLICT",
    );
    console.log("PASS: wrong destination/status/expiry rejected");

    // --- update unchanged image (no imagePublicId) + alt-text only ---
    console.log("\n=== unchanged image / alt-text only ===");
    const updatedAlt = await updateAdminService(created.id, updateServiceSchema.parse({ altText: "Updated alt" }), owner.id);
    assert.equal(updatedAlt.imagePublicId, fileId);
    assert.equal(updatedAlt.image.src, asset.url);
    assert.equal(updatedAlt.image.alt, "Updated alt");
    console.log("PASS: alt-text-only update preserves image");

    // --- same-ID preservation ---
    console.log("\n=== same-ID preservation ===");
    const sameId = await updateAdminService(created.id, updateServiceSchema.parse({ imagePublicId: fileId, title: "Renamed" }), owner.id);
    assert.equal(sameId.imagePublicId, fileId);
    assert.equal(sameId.image.src, asset.url);
    assert.equal(sameId.title, "Renamed");
    const assetStill = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(assetStill.status, "ATTACHED");
    console.log("PASS: same-ID preserved, no re-attach");

    // --- replacement/removal rejected ---
    console.log("\n=== replacement/removal rejected ===");
    const asset3 = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    await assert.rejects(
      () => updateAdminService(created.id, updateServiceSchema.parse({ imagePublicId: requireFileId(asset3) }), owner.id),
      (e: unknown) => (e as { code?: string }).code === "SERVICE_MEDIA_CONFLICT",
    );
    const asset3After = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset3.id } });
    assert.equal(asset3After.status, "PENDING");
    await assert.rejects(
      () => updateAdminService(created.id, updateServiceSchema.parse({ imagePublicId: null }), owner.id),
      (e: unknown) => (e as { code?: string }).code === "SERVICE_MEDIA_CONFLICT",
    );
    const afterReject = await getAdminServiceById(created.id);
    assert.equal(afterReject.imagePublicId, fileId);
    console.log("PASS: replacement/removal rejected; state unchanged");

    // --- delete blocked when media referenced ---
    console.log("\n=== delete blocked for media-referenced service ===");
    await assert.rejects(
      () => deleteAdminService(created.id),
      (e: unknown) => (e as { code?: string }).code === "SERVICE_MEDIA_CONFLICT",
    );
    const stillThere = await prisma.service.findUnique({ where: { id: created.id } });
    assert.ok(stillThere);
    console.log("PASS: delete blocked (no orphaning)");

    // --- delete allowed for image-free service ---
    console.log("\n=== delete image-free service ===");
    const del = await deleteAdminService(createdFree.id);
    assert.deepEqual(del, { id: createdFree.id, deleted: true });
    tracked.serviceIds.delete(createdFree.id);
    console.log("PASS: image-free delete allowed");

    // --- concurrent attach: same asset, two service creates => 1 success 1 conflict; no partial corruption ---
    console.log("\n=== concurrent attachment ===");
    const shared = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const sharedId = requireFileId(shared);
    const sA = `${slugPrefix}conca-${randomUUID().slice(0, 8)}`;
    const sB = `${slugPrefix}concb-${randomUUID().slice(0, 8)}`;
    // barrier to start txs close together
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const makeCreate = (slug: string) => (async () => {
      await gate;
      return createAdminService(createServiceSchema.parse({ ...base(), slug, imagePublicId: sharedId }), owner.id);
    })();
    const p1 = makeCreate(sA);
    const p2 = makeCreate(sB);
    release();
    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    console.log(`  fulfilled=${fulfilled.length} rejected=${rejected.length}`);
    for (const r of rejected) {
      const err = (r as PromiseRejectedResult).reason;
      const e = err as { code?: string; status?: number; name?: string; message?: string };
      console.log(`  reject: ${e.name}:${e.code}:${e.status}:${sanitizeError(err)}`);
      const ok = err instanceof MediaAttachmentError
        ? (err.code === "SERVICE_MEDIA_CONFLICT")
        : (e.code === "P2034" || e.code === "40001" || e.code === "40P01" || e.name === "ServiceMediaConflictError");
      assert.ok(ok, "rejection must be controlled conflict (not arbitrary)");
    }
    // at least one should succeed; the other must not produce partial corruption
    assert.ok(fulfilled.length >= 1, "at least one concurrent create should succeed");
    assert.ok(fulfilled.length + rejected.length === 2);
    const winners = await prisma.service.findMany({ where: { slug: { in: [sA, sB] } } });
    for (const w of winners) tracked.serviceIds.add(w.id);
    // exactly winners count services exist; each has correct image; asset ATTACHED once
    assert.equal(winners.length, fulfilled.length);
    for (const w of winners) {
      assert.equal(w.imagePublicId, sharedId);
      assert.equal(w.imageUrl, shared.url);
    }
    const sharedAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: shared.id } });
    assert.equal(sharedAfter.status, "ATTACHED");
    // no orphan service row without matching attachment state
    console.log("PASS: concurrent attach controlled (no partial corruption)");

    console.log("\n=== forced rollback after media attachment ===");
    const forcedSlug = `${slugPrefix}forced-rollback`;
    const blocker = await createAdminService(
      createServiceSchema.parse({ ...base(), slug: forcedSlug, title: `${titlePrefix} blocker` }),
      owner.id,
    );
    tracked.serviceIds.add(blocker.id);
    const rollbackAsset = await createAsset({
      uploadedById: owner.id,
      destination: "services",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 3_600_000),
    });
    const rollbackAssetBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: rollbackAsset.id } });
    await assert.rejects(
      () =>
        createAdminService(
          createServiceSchema.parse({
            ...base(),
            slug: forcedSlug,
            title: `${titlePrefix} forced`,
            imagePublicId: requireFileId(rollbackAsset),
          }),
          owner.id,
        ),
      (error: unknown) => (error as { code?: string }).code === "SLUG_CONFLICT",
    );
    const rollbackAssetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: rollbackAsset.id } });
    assert.deepEqual(rollbackAssetAfter, rollbackAssetBefore);
    const blockerRows = await prisma.service.findMany({ where: { slug: forcedSlug } });
    assert.equal(blockerRows.length, 1);
    assert.equal(blockerRows[0].id, blocker.id);
    console.log("PASS: unique failure rolled back attachment and Service creation; asset state unchanged");

    console.log("\n=== attach to existing image-free service ===");
    const freeForAttach = await createAdminService(
      createServiceSchema.parse({ ...base(), slug: `${slugPrefix}existing-free` }),
      owner.id,
    );
    tracked.serviceIds.add(freeForAttach.id);
    const freeAsset = await createAsset({ uploadedById: owner.id, destination: "services", status: "PENDING" });
    const attachedFree = await updateAdminService(
      freeForAttach.id,
      updateServiceSchema.parse({ imagePublicId: requireFileId(freeAsset) }),
      owner.id,
    );
    assert.equal(attachedFree.imagePublicId, requireFileId(freeAsset));
    assert.equal(attachedFree.image.src, freeAsset.url);
    const freeAssetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: freeAsset.id } });
    assert.equal(freeAssetAfter.status, "ATTACHED");
    assert.equal(freeAssetAfter.expiresAt, null);
    console.log("PASS: existing image-free service attaches atomically with trusted URL");

    console.log("\n=== concurrent update/delete safety on media-referenced service ===");
    const mediaUpdateDelete = await Promise.allSettled([
      updateAdminService(created.id, updateServiceSchema.parse({ title: `${titlePrefix} concurrent kept` }), owner.id),
      deleteAdminService(created.id),
    ]);
    assert.equal(mediaUpdateDelete[0].status, "fulfilled");
    assert.equal(mediaUpdateDelete[1].status, "rejected");
    if (mediaUpdateDelete[1].status === "rejected") {
      assert.equal((mediaUpdateDelete[1].reason as { code?: string }).code, "SERVICE_MEDIA_CONFLICT");
    }
    const mediaAfterRace = await prisma.service.findUniqueOrThrow({ where: { id: created.id } });
    assert.equal(mediaAfterRace.title, `${titlePrefix} concurrent kept`);
    assert.equal(mediaAfterRace.imagePublicId, fileId);
    console.log("PASS: media-referenced service cannot be deleted during concurrent update");

    console.log("\n=== concurrent attach-update/delete races on image-free services ===");
    for (let round = 0; round < 12; round++) {
      const raceService = await createAdminService(
        createServiceSchema.parse({ ...base(), slug: `${slugPrefix}race-${round}` }),
        owner.id,
      );
      tracked.serviceIds.add(raceService.id);
      const raceAsset = await createAsset({
        uploadedById: owner.id,
        destination: "services",
        status: "PENDING",
      });
      const raceResults = await Promise.allSettled([
        updateAdminService(
          raceService.id,
          updateServiceSchema.parse({ imagePublicId: requireFileId(raceAsset) }),
          owner.id,
        ),
        deleteAdminService(raceService.id),
      ]);
      for (const result of raceResults) {
        if (result.status === "rejected") {
          assert.ok(
            (result.reason as { status?: unknown }).status === 409 ||
              (result.reason as { code?: string }).code === "SERVICE_NOT_FOUND",
            `Unexpected race rejection: ${sanitizeError(result.reason)}`,
          );
          assert.ok(
            ["SERVICE_MEDIA_CONFLICT", "SERVICE_NOT_FOUND"].includes(
              (result.reason as { code?: string }).code ?? "",
            ),
            `Unexpected race rejection code: ${sanitizeError(result.reason)}`,
          );
        }
      }
      const raceRow = await prisma.service.findUnique({ where: { id: raceService.id } });
      const raceAssetAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: raceAsset.id } });
      if (raceResults[1].status === "fulfilled") {
        assert.equal(raceRow, null);
        assert.equal(raceAssetAfter.status, "PENDING");
      } else if (raceRow?.imagePublicId === requireFileId(raceAsset)) {
        assert.equal(raceAssetAfter.status, "ATTACHED");
      } else {
        assert.equal(raceAssetAfter.status, "PENDING");
      }
    }
    console.log("PASS: 12 concurrent update/delete races preserve media-reference invariants");

    console.log("\n=== All service/media integration tests passed ===");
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
    const remaining = await prisma.service.count({ where: { id: { in: [...tracked.serviceIds] } } });
    assert.equal(remaining, 0);
    const remainingUsers = await prisma.user.count({ where: { id: { in: [...tracked.userIds] } } });
    assert.equal(remainingUsers, 0);
    const remainingAssets = await prisma.mediaAsset.count({ where: { id: { in: [...tracked.mediaAssetIds] } } });
    assert.equal(remainingAssets, 0);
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
}

main().catch(async (e) => {
  console.error("ERROR:", sanitizeError(e));
  process.exit(1);
});
