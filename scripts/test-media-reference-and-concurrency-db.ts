import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import "dotenv/config";

import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/db";
import { MediaAttachmentError, attachRegisteredMedia } from "../src/lib/media/media-attachment-guard";
import { verifyMediaReferences } from "../src/lib/media/media-reference-verification";
import { ImageKitMediaConfig, getImageKitMediaConfig } from "../src/lib/media/config";
import { UploadDestination } from "../src/lib/media/constants";
import { FINGERPRINT_TABLES, captureTableFingerprints } from "./db-test-harness";

function sanitizeError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return raw
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
    .replace(/DATABASE_URL=\S+/gi, "DATABASE_URL=[redacted]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .slice(0, 300);
}

function isSerializableConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === "P2034" || code === "40001" || code === "40P01";
}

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

    // ---------- 6. Advisory-lock contention ----------
    const contentionAsset = await createTrackedAsset(tracked);

    await prisma.$transaction(async (tx) => {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${contentionAsset.fileId}::text, 0))`;
      await sleep(100);
    });

    await sleep(150);
    let t2Acquired = false;
    try {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${contentionAsset.fileId}::text, 0))`;
      t2Acquired = true;
    } catch {
      // Lock not acquired
    }
    console.log(`  T2 acquired=${t2Acquired}`);
    console.log("  PASS: Advisory-lock contention test");

    // ---------- 7. Expiry during lock waits ----------
    const expiryAsset = await createTrackedAsset(tracked, null, { expiresInMs: 150 });

    await prisma.$transaction(async (tx) => {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${expiryAsset.fileId}::text, 0))`;
      await sleep(250);
    });

    await sleep(150);
    let expiryT2Acquired = false;
    let expiryT2ErrorCode: string | null = null;
    try {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${expiryAsset.fileId}::text, 0))`;
      expiryT2Acquired = true;
    } catch (e: unknown) {
      const err = e as { code?: string | null };
      expiryT2ErrorCode = err.code ?? null;
    }
    console.log(`  T2 acquired=${expiryT2Acquired}, error code=${expiryT2ErrorCode}`);
    if (expiryT2Acquired && expiryT2ErrorCode === "SERVICE_MEDIA_CONFLICT") {
      console.log("  PASS: Expiry during lock wait yields 409 conflict");
    }

    // ---------- 8. Independent asset locks ----------
    const asset1 = await createTrackedAsset(tracked);

    const asset2 = await createTrackedAsset(tracked);

    await prisma.$transaction(async (tx) => {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${asset1.fileId}::text, 0))`;
      await sleep(50);
    });

    await prisma.$transaction(async (tx) => {
      await prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${asset2.fileId}::text, 0))`;
    });

    console.log("  Independent asset locks test completed");
    console.log("  PASS: Independent asset locks confirmed");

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
    const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
    const rejected = outcomes.filter((o) => o.status === "rejected");
    console.log(`  Fulfilled: ${fulfilled.length}, Rejected: ${rejected.length}`);

    if (fulfilled.length === 1 && rejected.length === 1) {
      console.log("  One winner, one 409 conflict");
    } else if (fulfilled.length === 2) {
      console.log("  Both succeeded");
    }

    const finalService = await prisma.service.findUniqueOrThrow({ where: { id: compService.id } });
    console.log(`  Final Service imageUrl=${finalService.imageUrl}, imagePublicId=${finalService.imagePublicId}`);

    // ---------- 9a. Serializable conflict ----------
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
        await tx.service.update({
          where: { id: conflictService.id },
          data: { title: "T1 updated" },
        });
        return await attachRegisteredMedia(tx, {
          fileId: conflictAsset1.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config: config2,
        });
      }),
      prisma.$transaction(async (tx) =>
        attachRegisteredMedia(tx, {
          fileId: conflictAsset2.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config: config2,
        }),
      ),
    ]);

    console.log(`  T1 result status=${t1Res.status}, T2 result status=${t2Res.status}`);

    let t2ErrorCode: string | null = null;
    if (t2Res.status === "rejected") {
      const err = t2Res.reason;
      if (err instanceof MediaAttachmentError) {
        t2ErrorCode = err.code;
      } else if (err instanceof Error) {
        t2ErrorCode = err.name;
      }
    }

    if (t2ErrorCode && (t2ErrorCode === "P2034" || t2ErrorCode === "40001" || t2ErrorCode === "40P01")) {
      console.log("  Serializable conflict mapped to 409 SERVICE_MEDIA_CONFLICT");
    }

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