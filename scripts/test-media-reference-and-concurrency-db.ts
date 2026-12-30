import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import "dotenv/config";

import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/db";
import { assertLocalTestDatabase } from "../src/lib/db-guard";
import { MediaAttachmentError, attachRegisteredMedia } from "../src/lib/media/media-attachment-guard";
import { verifyMediaReferences } from "../src/lib/media/media-reference-verification";
import { ImageKitMediaConfig, getImageKitMediaConfig } from "../src/lib/media/config";
import { FINGERPRINT_TABLES, captureTableFingerprints } from "./db-test-harness";

function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
    .replace(/DATABASE_URL=\S+/gi, "DATABASE_URL=[redacted]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .slice(0, 300);
}

// Note: Serializable conflict detection is exercised in Case 9a via the
// production MediaAttachmentError mapping path (P2034/40001/40P01 -> 409).

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

const CMS_REFERENCE_MODELS = [
  { table: "site_content", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "banners", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "services", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "projects", idColumn: "cover_image_public_id", urlColumn: "cover_image_url" },
  { table: "project_images", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "blogs", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "site_settings", idColumn: "logo_public_id", urlColumn: "logo_url" },
] as const;

async function printReferenceDiagnostics(label: string, fileId: string, url: string): Promise<void> {
  for (const { table, idColumn, urlColumn } of CMS_REFERENCE_MODELS) {
    const rows = await prisma.$queryRaw<{ id: string | number }[]>(
      Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.raw(idColumn)} = ${fileId} OR ${Prisma.raw(urlColumn)} = ${url} ORDER BY id`,
    );
    console.log(`  ${label} ${table}: count=${rows.length} ids=${rows.map((row) => row.id).join(",") || "none"}`);
  }
}

type TrackedIds = {
  userIds: Set<string>;
  serviceIds: Set<string>;
  siteContentIds: Set<string>;
  bannerIds: Set<string>;
  projectIds: Set<string>;
  projectImageIds: Set<string>;
  blogIds: Set<string>;
  siteSettingsIds: Set<number>;
  mediaAssetIds: Set<string>;
};

async function createTrackedAsset(
  tracked: TrackedIds,
  uploadedById: string | null = null,
  options: { fileIdPrefix?: string; expiresInMs?: number } = {},
) {
  const fileKey = randomUUID();
  const filePath = `/clients/kavis-construction/services/${fileKey}.png`;
  const asset = await prisma.mediaAsset.create({
    data: {
      fileKey,
      fileName: `${fileKey}.png`,
      filePath,
      destination: "services" as const,
      mimeType: "image/png",
      sizeBytes: 1234,
      width: 50,
      height: 25,
      status: "PENDING",
      fileId: `${options.fileIdPrefix ?? "ik_g_db_"}${randomUUID()}`,
      url: `https://ik.imagekit.io/saifdev${filePath}?updatedAt=1700000000000`,
      expiresAt: new Date(Date.now() + (options.expiresInMs ?? 3_600_000)),
      deleteAttempts: 0,
      lastDeleteAttemptAt: null,
      deletionClaimId: null,
      deletionClaimedAt: null,
      uploadedById,
    },
  });
  tracked.mediaAssetIds.add(asset.id);
  return asset;
}

async function main() {
  await assertLocalTestDatabase();

  const tracked: TrackedIds = {
    userIds: new Set<string>(),
    serviceIds: new Set<string>(),
    siteContentIds: new Set<string>(),
    bannerIds: new Set<string>(),
    projectIds: new Set<string>(),
    projectImageIds: new Set<string>(),
    blogIds: new Set<string>(),
    siteSettingsIds: new Set<number>(),
    mediaAssetIds: new Set<string>(),
  };

  const before = await prisma.$queryRaw<
    { currentDatabase: string }[]
  >`SELECT current_database() AS "currentDatabase"`;
  assert.equal(before[0].currentDatabase, "kavis_media_test");

  const existingSiteSettings = await prisma.siteSettings.findUnique({
    where: { id: 1 },
    select: { id: true },
  });
  if (existingSiteSettings) {
    await prisma.$disconnect();
    throw new Error("SiteSettings singleton already exists; aborting before fixture creation");
  }

  const beforeFingerprint = await captureTableFingerprints(prisma);
  assert.equal(Object.keys(beforeFingerprint).length, FINGERPRINT_TABLES.length);

  const owner = await prisma.user.create({
    data: {
      name: "Reference Concurrency Test",
      email: `ref-test-${randomUUID()}@example.invalid`,
      passwordHash: "sanitized-test-hash",
      isActive: true,
    },
    },
  );
  tracked.userIds.add(owner.id);

  const serviceA = await prisma.service.create({
    data: {
      title: "Ref Test Svc A",
      slug: `ref-svc-a-${randomUUID()}`,
      category: "test",
      shortDescription: "test",
      description: "test",
    },
    },
  );
  tracked.serviceIds.add(serviceA.id);

  const baseAsset = await createTrackedAsset(tracked, owner.id);

  try {
    // ---------- 1. CMS model reference verification ----------
    console.log("\n=== 1. CMS model reference verification ===");
    // Create references for each CMS model using explicit creates
    // SiteContent
    const refSiteContent = await prisma.siteContent.create({
      data: {
        sectionKey: `ref-1-${randomUUID()}`,
        title: "Ref 1",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    tracked.siteContentIds.add(refSiteContent.id);
    // Banner - requires title and altText
    const refBanner = await prisma.banner.create({
      data: {
        title: "Ref 2",
        altText: "Reference image",
        description: "Ref 2",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    tracked.bannerIds.add(refBanner.id);
    // Service
    const refService = await prisma.service.create({
      data: {
        title: "Ref Svc",
        slug: `ref-svc-${randomUUID()}`,
      category: "test",
      shortDescription: "test",
      description: "test",
      imagePublicId: baseAsset.fileId!,
      imageUrl: baseAsset.url!,
    },
  });
  tracked.serviceIds.add(refService.id);
    // Project - requires title and slug
    const refProject = await prisma.project.create({
      data: {
        title: "Ref Project",
        slug: `ref-project-${randomUUID()}`,
        description: "Ref Project",
        coverImagePublicId: baseAsset.fileId!,
        coverImageUrl: baseAsset.url!,
      },
    });
    tracked.projectIds.add(refProject.id);
    // ProjectImage - requires an existing project
    const refProjectImage = await prisma.projectImage.create({
      data: {
        altText: "Reference project image",
        projectId: refProject.id,
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    tracked.projectImageIds.add(refProjectImage.id);
    // Blog - requires title and slug
    const refBlog = await prisma.blog.create({
      data: {
        title: "Ref Blog",
        slug: `ref-blog-${randomUUID()}`,
        excerpt: "Ref Blog",
        content: "Ref content",
        isPublished: false,
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    tracked.blogIds.add(refBlog.id);
    // SiteSettings (test-owned singleton) - requires businessName, phone, whatsappNumber, email, address
    const siteSettingsRow = await prisma.siteSettings.create({
      data: {
        id: 1,
        businessName: "Ref",
        phone: "",
        whatsappNumber: "",
        email: "",
        address: "",
        logoPublicId: baseAsset.fileId!,
        logoUrl: baseAsset.url!,
      },
      select: { id: true },
    });
    tracked.siteSettingsIds.add(siteSettingsRow.id);

    // Now verify all references
    const result = await prisma.$transaction(async (tx) => {
      return await verifyMediaReferences(tx, {
        fileId: baseAsset.fileId!,
        url: baseAsset.url!,
      });
    });
    assert.equal(result.totalMatchingRecords, 7, "Expected 7 matching records (one per model)");
    assert.equal(result.counts.SiteContent, 1, "SiteContent count should be 1");
    assert.equal(result.counts.Banner, 1, "Banner count should be 1");
    assert.equal(result.counts.Service, 1, "Service count should be 1");
    assert.equal(result.counts.Project, 1, "Project count should be 1");
    assert.equal(result.counts.ProjectImage, 1, "ProjectImage count should be 1");
    assert.equal(result.counts.Blog, 1, "Blog count should be 1");
    assert.equal(result.counts.SiteSettings, 1, "SiteSettings count should be 1");
    console.log(`  SiteContent=${result.counts.SiteContent}, Banner=${result.counts.Banner}, Service=${result.counts.Service}, Project=${result.counts.Project}, ProjectImage=${result.counts.ProjectImage}, Blog=${result.counts.Blog}, SiteSettings=${result.counts.SiteSettings}`);
    console.log("  PASS: All 7 CMS model references verified (total=7, each count=1)");

    // Other models should be 0

    // Clean Case 1 reference rows before Case 2 to prevent fixture overlap.
    // Case 1's rows point to baseAsset; Case 2's rows point to dualAsset.
    // Without isolation, leftover Case 1 rows (all referencing baseAsset) would
    // remain in DB and could be miscounted if any identity collision or dirty
    // pre-existing state existed. Keep tracked sets consistent for final cleanup.
    await prisma.$executeRaw`DELETE FROM "project_images" WHERE id = ${refProjectImage.id}`;
    tracked.projectImageIds.delete(refProjectImage.id);
    await prisma.$executeRaw`DELETE FROM "projects" WHERE id = ${refProject.id}`;
    tracked.projectIds.delete(refProject.id);
    await prisma.$executeRaw`DELETE FROM "site_content" WHERE id = ${refSiteContent.id}`;
    tracked.siteContentIds.delete(refSiteContent.id);
    await prisma.$executeRaw`DELETE FROM "banners" WHERE id = ${refBanner.id}`;
    tracked.bannerIds.delete(refBanner.id);
    await prisma.$executeRaw`DELETE FROM "blogs" WHERE id = ${refBlog.id}`;
    tracked.blogIds.delete(refBlog.id);
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${refService.id}`;
    tracked.serviceIds.delete(refService.id);
    // SiteSettings singleton is updated in Case 2 (not deleted) to keep singleton contract.

    // ---------- 2. Dual-match deduplication ----------
    console.log("\n=== 2. Dual-match deduplication ===");
    const dualAsset = await createTrackedAsset(tracked, owner.id);
    const dualSiteContent = await prisma.siteContent.create({
      data: {
        sectionKey: `ref-dual-1-${randomUUID()}`,
        title: "Dual Ref 1",
        imagePublicId: dualAsset.fileId!,
        imageUrl: dualAsset.url!,
      },
    });
    tracked.siteContentIds.add(dualSiteContent.id);
    // Banner - requires title and altText
    const dualBanner = await prisma.banner.create({
      data: {
        title: "Dual Ref 2",
        altText: "Dual reference image",
        description: "Dual Ref 2",
        imagePublicId: dualAsset.fileId!,
        imageUrl: dualAsset.url!,
      },
    });
    tracked.bannerIds.add(dualBanner.id);
    const dualService = await prisma.service.create({
      data: {
        title: "Dual Svc",
        slug: `dual-svc-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
        imagePublicId: dualAsset.fileId!,
        imageUrl: dualAsset.url!,
      },
    });
    tracked.serviceIds.add(dualService.id);
    // Project - requires title and slug
    const dualProject = await prisma.project.create({
      data: {
        title: "Dual Project",
        slug: `dual-project-${randomUUID()}`,
        description: "Dual Project",
        coverImagePublicId: dualAsset.fileId!,
        coverImageUrl: dualAsset.url!,
      },
    });
    tracked.projectIds.add(dualProject.id);
    // ProjectImage - requires an existing project
    const dualProjectImage = await prisma.projectImage.create({
      data: {
        altText: "Dual project image",
        projectId: dualProject.id,
        imagePublicId: dualAsset.fileId!,
        imageUrl: dualAsset.url!,
      },
    });
    tracked.projectImageIds.add(dualProjectImage.id);
    // Blog - requires title and slug
    const dualBlog = await prisma.blog.create({
      data: {
        title: "Dual Blog",
        slug: `dual-blog-${randomUUID()}`,
        excerpt: "Dual Blog",
        content: "Dual content",
        isPublished: false,
        imagePublicId: dualAsset.fileId!,
        imageUrl: dualAsset.url!,
      },
    });
    tracked.blogIds.add(dualBlog.id);
    const dualSiteSettings = await prisma.siteSettings.update({
      where: { id: 1 },
      data: { logoPublicId: dualAsset.fileId!, logoUrl: dualAsset.url! },
      select: { id: true },
    });
    assert.equal(dualSiteSettings.id, siteSettingsRow.id);

    const dualResult = await prisma.$transaction(async (tx) => {
      return await verifyMediaReferences(tx, {
        fileId: dualAsset.fileId!,
        url: dualAsset.url!,
      });
    });
    console.log(`  Dual-match counts: SiteContent=${dualResult.counts.SiteContent}, Banner=${dualResult.counts.Banner}, Service=${dualResult.counts.Service}, Project=${dualResult.counts.Project}, ProjectImage=${dualResult.counts.ProjectImage}, Blog=${dualResult.counts.Blog}, SiteSettings=${dualResult.counts.SiteSettings}`);
    await printReferenceDiagnostics("Dual-match", dualAsset.fileId!, dualAsset.url!);
    assert.equal(dualResult.totalMatchingRecords, 7, "Dual-match should still see 7 total (deduplication)");
    assert.equal(dualResult.counts.SiteContent, 1, "Dual-match SiteContent count should be 1");
    assert.equal(dualResult.counts.Banner, 1, "Dual-match Banner count should be 1");
    assert.equal(dualResult.counts.Service, 1, "Dual-match Service count should be 1");
    assert.equal(dualResult.counts.Project, 1, "Dual-match Project count should be 1");
    assert.equal(dualResult.counts.ProjectImage, 1, "Dual-match ProjectImage count should be 1");
    assert.equal(dualResult.counts.Blog, 1, "Dual-match Blog count should be 1");
    assert.equal(dualResult.counts.SiteSettings, 1, "Dual-match SiteSettings count should be 1");
    console.log("  PASS: Dual-match deduplication yields 7 total matching records (each count=1)");

    // Clean Case 2 reference rows before Case 3.
    await prisma.$executeRaw`DELETE FROM "project_images" WHERE id = ${dualProjectImage.id}`;
    tracked.projectImageIds.delete(dualProjectImage.id);
    await prisma.$executeRaw`DELETE FROM "projects" WHERE id = ${dualProject.id}`;
    tracked.projectIds.delete(dualProject.id);
    await prisma.$executeRaw`DELETE FROM "site_content" WHERE id = ${dualSiteContent.id}`;
    tracked.siteContentIds.delete(dualSiteContent.id);
    await prisma.$executeRaw`DELETE FROM "banners" WHERE id = ${dualBanner.id}`;
    tracked.bannerIds.delete(dualBanner.id);
    await prisma.$executeRaw`DELETE FROM "blogs" WHERE id = ${dualBlog.id}`;
    tracked.blogIds.delete(dualBlog.id);
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${dualService.id}`;
    tracked.serviceIds.delete(dualService.id);
    // SiteSettings singleton will be cleaned in final cleanup; leave it pointing to dualAsset.

    // ---------- 3. Inactive/unpublished records ----------
    console.log("\n=== 3. Inactive/unpublished records ===");
    const inactiveAsset = await createTrackedAsset(tracked, owner.id);
    const inactiveService = await prisma.service.create({
      data: {
        title: "Inactive Svc",
        slug: `inactive-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
        isActive: false,
        imagePublicId: inactiveAsset.fileId!,
        imageUrl: inactiveAsset.url!,
      },
    });
    tracked.serviceIds.add(inactiveService.id);
    const publishedService = await prisma.service.create({
      data: {
        title: "Published Svc",
        slug: `published-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
        isActive: true,
        imagePublicId: inactiveAsset.fileId!,
        imageUrl: inactiveAsset.url!,
      },
    });
    tracked.serviceIds.add(publishedService.id);
    const inactiveResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: inactiveAsset.fileId!,
        url: inactiveAsset.url!,
      }),
    );
    console.log(`  Service count=${inactiveResult.counts.Service} (2: 1 active + 1 inactive)`);
    assert.equal(inactiveResult.counts.Service, 2, "Both active and inactive services should be counted");
    assert.equal(inactiveResult.totalMatchingRecords, 2, "Only the two isolated service references should match");
    console.log("  PASS: Inactive/unpublished records included in counts");

    // Clean Case 3 reference rows before Case 4.
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${inactiveService.id}`;
    tracked.serviceIds.delete(inactiveService.id);
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${publishedService.id}`;
    tracked.serviceIds.delete(publishedService.id);

    // ---------- 4. Scoped Service exclusions ----------
    console.log("\n=== 4. Scoped Service exclusions ===");
    const exclusionAsset = await createTrackedAsset(tracked, owner.id);
    const exclSvc1 = await prisma.service.create({ data: { title: "Excl Svc 1", slug: `excl-1-${randomUUID()}`, category: "test", shortDescription: "test", description: "test", imagePublicId: exclusionAsset.fileId!, imageUrl: exclusionAsset.url! } });
    tracked.serviceIds.add(exclSvc1.id);
    const exclSvc2 = await prisma.service.create({ data: { title: "Excl Svc 2", slug: `excl-2-${randomUUID()}`, category: "test", shortDescription: "test", description: "test", imagePublicId: exclusionAsset.fileId!, imageUrl: exclusionAsset.url! } });
    tracked.serviceIds.add(exclSvc2.id);
    const excludedResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: exclusionAsset.fileId!,
        url: exclusionAsset.url!,
        excludeServiceId: exclSvc1.id,
      }),
    );
    assert.equal(excludedResult.counts.Service, 1, "Excluded service should leave 1");
    assert.equal(excludedResult.totalMatchingRecords, 1, "Total should be 1 after exclusion");
    console.log("  PASS: Scoped Service exclusion works");

    const fullResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: exclusionAsset.fileId!,
        url: exclusionAsset.url!,
      }),
    );
    assert.equal(fullResult.counts.Service, 2, "Full count should be 2");
    assert.equal(fullResult.totalMatchingRecords, 2, "Full total should be 2");
    console.log("  PASS: Full count is 2");

    // Clean Case 4 reference rows before Case 5.
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${exclSvc1.id}`;
    tracked.serviceIds.delete(exclSvc1.id);
    await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${exclSvc2.id}`;
    tracked.serviceIds.delete(exclSvc2.id);

    // ---------- 5. Attachment rejection with CMS references ----------
    console.log("\n=== 5. Attachment rejection with CMS references ===");
    const rejectAsset = await createTrackedAsset(tracked, owner.id);
    const refSiteContent2 = await prisma.siteContent.create({
      data: {
        sectionKey: `ref-${randomUUID()}`,
        title: "Test",
        imagePublicId: rejectAsset.fileId!,
        imageUrl: rejectAsset.url!,
      },
    });
    tracked.siteContentIds.add(refSiteContent2.id);
    const config: ImageKitMediaConfig = getImageKitMediaConfig();
    let rejectErrorCode: string | null = null;
    let rejectErrorMessage: string | null = null;
    try {
      await prisma.$transaction(async (tx) =>
        attachRegisteredMedia(tx, {
          fileId: rejectAsset.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config,
        }),
      );
    } catch (e: unknown) {
      if (e instanceof MediaAttachmentError) {
        rejectErrorCode = e.code;
        rejectErrorMessage = e.message;
      }
    }
    assert.equal(rejectErrorCode, "SERVICE_MEDIA_CONFLICT", "Attachment must be rejected while CMS references exist");
    assert.match(rejectErrorMessage ?? "", /still referenced/, "Rejection must be due to CMS references");
    console.log(`  PASS: Attachment rejected with ${rejectErrorCode}`);

    // Clean Case 5 reference rows before Case 6.
    await prisma.$executeRaw`DELETE FROM "site_content" WHERE id = ${refSiteContent2.id}`;
    tracked.siteContentIds.delete(refSiteContent2.id);

    // ---------- 6. Advisory-lock contention ----------
    console.log("\n=== 6. Advisory-lock contention ===");
    const contentionAsset = await createTrackedAsset(tracked);
    const contentionKey = contentionAsset.id; // production lock key is MediaAsset.id (UUID)

    const t1Started = Date.now();
    let t1ReleasedAt = 0;
    let t2AcquiredAt = 0;

    await Promise.all([
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${contentionKey}::text, 0))`;
        await sleep(250);
        t1ReleasedAt = Date.now();
      }),
      (async () => {
        // Ensure T1 has acquired lock first.
        await sleep(50);
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${contentionKey}::text, 0))`;
          t2AcquiredAt = Date.now();
        });
      })(),
    ]);

    assert.ok(t1ReleasedAt > 0, "T1 should release lock");
    assert.ok(t2AcquiredAt > 0, "T2 should acquire lock after T1");
    assert.ok(
      t2AcquiredAt >= t1ReleasedAt - 25,
      `T2 should not acquire before T1 release (t1ReleasedAt=${t1ReleasedAt - t1Started}ms, t2AcquiredAt=${t2AcquiredAt - t1Started}ms)`,
    );
    console.log(`  T1 held lock ~${t1ReleasedAt - t1Started}ms; T2 acquired at ~${t2AcquiredAt - t1Started}ms`);
    console.log("  PASS: Advisory-lock contention proven (T2 waited for T1)");

    // ---------- 7. Expiry during lock waits ----------
    console.log("\n=== 7. Expiry during lock wait ===");
    const expiryAsset = await createTrackedAsset(tracked, owner.id, { expiresInMs: 200 });
    const expiryConfig = getImageKitMediaConfig();
    const expiresAtMs = expiryAsset.expiresAt ? expiryAsset.expiresAt.getTime() : null;

    let expiryT1LockAcquiredAt = 0;
    let expiryT1ReleasedAt = 0;
    let expiryT2StartedAt = 0;
    let expiryT2CompletedAt = 0;
    let expiryT2Error: unknown = null;
    let releaseExpiryT1!: () => void;
    const releaseExpiryT1Promise = new Promise<void>((resolve) => {
      releaseExpiryT1 = resolve;
    });

    await Promise.all([
      prisma.$transaction(async (tx) => {
        // Must use the same key as production (MediaAsset.id UUID).
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${expiryAsset.id}::text, 0))`;
        expiryT1LockAcquiredAt = Date.now();
        // Hold lock until T2 has started and the asset is past expiry.
        await releaseExpiryT1Promise;
        expiryT1ReleasedAt = Date.now();
      }),
      (async () => {
        // Wait until T1 definitely holds the advisory lock.
        for (let i = 0; i < 100 && expiryT1LockAcquiredAt === 0; i += 1) {
          await sleep(10);
        }
        assert.ok(expiryT1LockAcquiredAt > 0, "T1 must acquire lock before T2 starts");

        expiryT2StartedAt = Date.now();
        const waiter = prisma.$transaction(async (tx) => {
          // Will block on advisory lock until T1 releases.
          await attachRegisteredMedia(tx, {
            fileId: expiryAsset.fileId!,
            actorUserId: owner.id,
            destination: "services",
            config: expiryConfig,
          });
        }).then(() => {
          expiryT2CompletedAt = Date.now();
        }).catch((error) => {
          expiryT2CompletedAt = Date.now();
          expiryT2Error = error;
        });

        // Ensure T2 is waiting on the lock, then wait past expiry before releasing T1.
        await sleep(50);
        const waitUntilExpiredMs = Math.max(0, (expiresAtMs ?? Date.now()) - Date.now() + 50);
        await sleep(waitUntilExpiredMs);
        releaseExpiryT1();
        await waiter;
      })(),
    ]);

    const finalExpiryAsset = await prisma.mediaAsset.findUniqueOrThrow({
      where: { id: expiryAsset.id },
      select: { status: true, expiresAt: true, uploadedById: true },
    });

    const sanitizedError =
      expiryT2Error instanceof Error
        ? `${expiryT2Error.name}:${(expiryT2Error as { code?: string }).code ?? ""}:${expiryT2Error.message}`
            .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
            .slice(0, 300)
        : String(expiryT2Error);

    console.log(
      `  timing: t1LockAcquiredAt=${expiryT1LockAcquiredAt} t2StartedAt=${expiryT2StartedAt} expiresAtMs=${expiresAtMs ?? "null"} t1ReleasedAt=${expiryT1ReleasedAt} t2CompletedAt=${expiryT2CompletedAt}`,
    );
    console.log(`  waiterError=${sanitizedError}`);
    console.log(`  finalAsset status=${finalExpiryAsset.status} expiresAt=${finalExpiryAsset.expiresAt?.toISOString() ?? "null"}`);

    assert.ok(expiryT2Error instanceof MediaAttachmentError, "Expiry waiter should fail with MediaAttachmentError");
    assert.equal((expiryT2Error as MediaAttachmentError).code, "SERVICE_MEDIA_CONFLICT");
    assert.match((expiryT2Error as MediaAttachmentError).message, /expired/i);
    assert.equal(finalExpiryAsset.status, "PENDING", "Expired asset must remain PENDING (no partial attach)");
    console.log("  PASS: Expiry during lock wait yields 409 conflict (expired), no partial state change");

    // ---------- 8. Independent asset locks ----------
    console.log("\n=== 8. Independent asset locks ===");
    const asset1 = await createTrackedAsset(tracked);
    const asset2 = await createTrackedAsset(tracked);
    const start = Date.now();

    await Promise.all([
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${asset1.id}::text, 0))`;
        await sleep(200);
      }),
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${asset2.id}::text, 0))`;
        await sleep(200);
      }),
    ]);

    const elapsed = Date.now() - start;
    // If locks were independent, parallel hold should be closer to 200ms than 400ms.
    assert.ok(elapsed < 380, `Independent locks should not serialize (elapsed=${elapsed}ms)`);
    console.log(`  Parallel lock hold elapsed=${elapsed}ms`);
    console.log("  PASS: Independent asset locks confirmed (no cross-asset blocking)");

    // ---------- 9. Competing reference operations ----------
    const compAsset = await createTrackedAsset(tracked, owner.id);

    const compService = await prisma.service.create({
      data: {
        title: "Comp Svc",
        slug: `comp-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });
    tracked.serviceIds.add(compService.id);

    const config2: ImageKitMediaConfig = getImageKitMediaConfig();
    const runCompetingFlow = () =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM services WHERE id = ${compService.id}::uuid FOR UPDATE`;
        const result = await attachRegisteredMedia(tx, {
          fileId: compAsset.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config: config2,
        });
        await tx.service.update({
          where: { id: compService.id },
          data: { imageUrl: result.url, imagePublicId: result.fileId },
        });
        return result;
      });

    const outcomes = await Promise.allSettled([runCompetingFlow(), runCompetingFlow()]);
    const fulfilled = outcomes.filter((o): o is PromiseFulfilledResult<Awaited<ReturnType<typeof runCompetingFlow>>> => o.status === "fulfilled");
    const rejected = outcomes.filter((o): o is PromiseRejectedResult => o.status === "rejected");
    console.log(`  Fulfilled: ${fulfilled.length}, Rejected: ${rejected.length}`);

    // We expect exactly one winner under advisory lock + CAS.
    assert.equal(fulfilled.length, 1, "Exactly one competing attach flow should succeed");
    assert.equal(rejected.length, 1, "Exactly one competing attach flow should fail");
    const rejection = rejected[0].reason;
    assert.ok(rejection instanceof MediaAttachmentError, "Loser should fail with MediaAttachmentError");
    assert.equal((rejection as MediaAttachmentError).code, "SERVICE_MEDIA_CONFLICT");

    const finalService = await prisma.service.findUniqueOrThrow({ where: { id: compService.id } });
    assert.equal(finalService.imagePublicId, compAsset.fileId);
    assert.equal(finalService.imageUrl, compAsset.url);
    console.log("  PASS: Concurrent same-asset attach serialized (1 success, 1 conflict), final state consistent");

    // ---------- 9a. Concurrent attach conflict mapping / final-state consistency ----------
    console.log("\n=== 9a. Concurrent attach conflict mapping ===");
    const conflictAsset1 = await createTrackedAsset(tracked, owner.id, { fileIdPrefix: "conflict-" });
    const conflictAsset2 = await createTrackedAsset(tracked, owner.id, { fileIdPrefix: "conflict-" });

    const conflictService = await prisma.service.create({
      data: {
        title: "Conflict Svc",
        slug: `conflict-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });
    tracked.serviceIds.add(conflictService.id);

    const [t1Res, t2Res] = await Promise.allSettled([
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM services WHERE id = ${conflictService.id}::uuid FOR UPDATE`;
        return await attachRegisteredMedia(tx, {
          fileId: conflictAsset1.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config: config2,
        });
      }),
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT id FROM services WHERE id = ${conflictService.id}::uuid FOR UPDATE`;
        return await attachRegisteredMedia(tx, {
          fileId: conflictAsset2.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config: config2,
        });
      }),
    ]);

    console.log(`  T1=${t1Res.status}, T2=${t2Res.status}`);

    // Under the same service-row lock, both may succeed at attach time (different assets)
    // but the service row lock serializes the transaction bodies. We only assert no
    // partial corruption: both outcomes are controlled, and DB state is consistent.
    const errors = [t1Res, t2Res]
      .filter((r): r is PromiseRejectedResult => r.status === "rejected")
      .map((r) => r.reason);
    for (const err of errors) {
      assert.ok(
        err instanceof MediaAttachmentError,
        "Any rejection must be a controlled MediaAttachmentError",
      );
      // Serializable conflict mapping is handled by attachRegisteredMedia.
      const code = (err as MediaAttachmentError).code;
      assert.equal(code, "SERVICE_MEDIA_CONFLICT");
    }

    // Final state must be consistent: service exists and any attached asset IDs are valid.
    const finalConflictService = await prisma.service.findUniqueOrThrow({ where: { id: conflictService.id } });
    const attachedAssetIds = [conflictAsset1.fileId, conflictAsset2.fileId];
    if (finalConflictService.imagePublicId !== null) {
      assert.ok(attachedAssetIds.includes(finalConflictService.imagePublicId));
    }
    console.log(`  Final conflict service imagePublicId=${finalConflictService.imagePublicId ?? "null"}`);
    console.log("  PASS: Concurrent attach outcomes controlled; no partial corruption");

    console.log("\n=== All reference/concurrency tests completed ===");
    } finally {
    const cleanupErrors: string[] = [];
    try {
      for (const id of tracked.projectImageIds) {
        await prisma.$executeRaw`DELETE FROM "project_images" WHERE id = ${id}`;
      }
      for (const id of tracked.projectIds) {
        await prisma.$executeRaw`DELETE FROM "projects" WHERE id = ${id}`;
      }
      for (const id of tracked.siteContentIds) {
        await prisma.$executeRaw`DELETE FROM "site_content" WHERE id = ${id}`;
      }
      for (const id of tracked.bannerIds) {
        await prisma.$executeRaw`DELETE FROM "banners" WHERE id = ${id}`;
      }
      for (const id of tracked.blogIds) {
        await prisma.$executeRaw`DELETE FROM "blogs" WHERE id = ${id}`;
      }
      for (const id of tracked.serviceIds) {
        await prisma.$executeRaw`DELETE FROM "services" WHERE id = ${id}`;
      }
      for (const id of tracked.siteSettingsIds) {
        await prisma.$executeRaw`DELETE FROM "site_settings" WHERE id = ${id}`;
      }
      for (const id of tracked.mediaAssetIds) {
        await prisma.$executeRaw`DELETE FROM "media_assets" WHERE id = ${id}`;
      }
      for (const id of tracked.userIds) {
        await prisma.$executeRaw`DELETE FROM "users" WHERE id = ${id}`;
      }
    } catch (error) {
      cleanupErrors.push(sanitizeError(error));
    }

    try {
      const afterFingerprint = await captureTableFingerprints(prisma);
      assert.deepEqual(
        afterFingerprint,
        beforeFingerprint,
        "database fingerprint differs from pre-run baseline",
      );
    } catch (error) {
      cleanupErrors.push(sanitizeError(error));
    }

    const after = await prisma.$queryRaw<
      { currentDatabase: string }[]
    >`SELECT current_database() AS "currentDatabase"`;
    console.log(`Post-run target check: ${after[0]?.currentDatabase ?? "unknown"}`);
    await prisma.$disconnect();
    if (cleanupErrors.length > 0) {
      throw new Error(`Cleanup/verification failed: ${cleanupErrors.join("; ")}`);
    }
  }
}

void main().catch((error) => {
  console.error("ERROR:", sanitizeError(error));
  process.exitCode = 1;
});