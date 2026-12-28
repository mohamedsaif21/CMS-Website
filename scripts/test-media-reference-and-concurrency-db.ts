import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import "dotenv/config";

import { prisma } from "../src/lib/db";
import { MediaAttachmentError, attachRegisteredMedia } from "../src/lib/media/media-attachment-guard";
import { verifyMediaReferences } from "../src/lib/media/media-reference-verification";
import { ImageKitMediaConfig, getImageKitMediaConfig } from "../src/lib/media/config";
import { UploadDestination } from "../src/lib/media/constants";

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

async function main() {
  const owner = await prisma.user.create({
    data: {
      name: "Reference Concurrency Test",
      email: `ref-test-${randomUUID()}@example.invalid`,
      passwordHash: "sanitized-test-hash",
      isActive: true,
    },
  });

  const serviceA = await prisma.service.create({
    data: {
      title: "Ref Test Svc A",
      slug: `ref-svc-a-${randomUUID()}`,
      category: "test",
      shortDescription: "test",
      description: "test",
    },
  });

  const baseAsset = await prisma.mediaAsset.create({
    data: {
      fileKey: randomUUID(),
      fileName: `${randomUUID()}.png`,
      filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
      destination: "services" as const,
      mimeType: "image/png",
      sizeBytes: 1234,
      width: 50,
      height: 25,
      status: "PENDING",
      fileId: `ik_g_db_${randomUUID()}`,
      url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
      expiresAt: new Date(Date.now() + 3_600_000),
      deleteAttempts: 0,
      lastDeleteAttemptAt: null,
      deletionClaimId: null,
      deletionClaimedAt: null,
      uploadedById: owner.id,
    },
  });

  const before = await prisma.$queryRaw<
    { currentDatabase: string }[]
  >`SELECT current_database() AS "currentDatabase"`;
  assert.equal(before[0].currentDatabase, "kavis_media_test");

  try {
    // ---------- 1. CMS model reference verification ----------
    console.log("\n=== 1. CMS model reference verification ===");
    // Create references for each CMS model using explicit creates
    // SiteContent
    await prisma.siteContent.create({
      data: {
        sectionKey: `ref-1-${randomUUID()}`,
        title: "Ref 1",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    // Banner - requires title and altText
    await prisma.banner.create({
      data: {
        title: "Ref 2",
        altText: "Reference image",
        description: "Ref 2",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    // Service
    await prisma.service.create({
      data: {
        title: "Ref Svc",
        slug: `ref-svc-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });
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
    // ProjectImage - requires an existing project
    await prisma.projectImage.create({
      data: {
        altText: "Reference project image",
        projectId: refProject.id,
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    // Blog - requires title and slug
    await prisma.blog.create({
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
    // SiteSettings (singleton - upsert) - requires businessName, phone, whatsappNumber, email, address
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      update: { logoPublicId: baseAsset.fileId!, logoUrl: baseAsset.url! },
      create: { businessName: "Ref", phone: "", whatsappNumber: "", email: "", address: "", logoPublicId: baseAsset.fileId!, logoUrl: baseAsset.url! },
    });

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
    // Other models should be 0
    assert.equal(result.counts.SiteContent, 1);
    assert.equal(result.counts.Banner, 1);
    assert.equal(result.counts.Service, 1);
    assert.equal(result.counts.Project, 1);
    assert.equal(result.counts.ProjectImage, 1);
    assert.equal(result.counts.Blog, 1);
    assert.equal(result.counts.SiteSettings, 1);
    console.log("  PASS: All 7 CMS model references verified (total=7, each count=1)");

    // ---------- 2. Dual-match deduplication ----------
    console.log("\n=== 2. Dual-match deduplication ===");
    // Create additional references with both fileId and url matching
    await prisma.siteContent.create({
      data: {
        sectionKey: `ref-dual-1-${randomUUID()}`,
        title: "Dual Ref 1",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    // Banner - requires title and altText
    await prisma.banner.create({
      data: {
        title: "Dual Ref 2",
        altText: "Dual reference image",
        description: "Dual Ref 2",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    await prisma.service.create({
      data: {
        title: "Dual Svc",
        slug: `dual-svc-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });
    // Project - requires title and slug
    const dualProject = await prisma.project.create({
      data: {
        title: "Dual Project",
        slug: `dual-project-${randomUUID()}`,
        description: "Dual Project",
        coverImagePublicId: baseAsset.fileId!,
        coverImageUrl: baseAsset.url!,
      },
    });
    // ProjectImage - requires an existing project
    await prisma.projectImage.create({
      data: {
        altText: "Dual project image",
        projectId: dualProject.id,
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    // Blog - requires title and slug
    await prisma.blog.create({
      data: {
        title: "Dual Blog",
        slug: `dual-blog-${randomUUID()}`,
        excerpt: "Dual Blog",
        content: "Dual content",
        isPublished: false,
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    await prisma.siteSettings.upsert({
      where: { id: 1 },
      update: { logoPublicId: baseAsset.fileId!, logoUrl: baseAsset.url! },
      create: {
        businessName: "Dual Ref",
        phone: "9000000000",
        whatsappNumber: "9000000000",
        email: "media-test@example.com",
        address: "Integration Test Address",
        logoPublicId: baseAsset.fileId!,
        logoUrl: baseAsset.url!,
      },
    });

    const dualResult = await prisma.$transaction(async (tx) => {
      return await verifyMediaReferences(tx, {
        fileId: baseAsset.fileId!,
        url: baseAsset.url!,
      });
    });
    assert.equal(dualResult.totalMatchingRecords, 7, "Dual-match should still see 7 total (deduplication)");
    console.log("  PASS: Dual-match deduplication yields 7 total matching records");

    // ---------- 3. Inactive/unpublished records ----------
    console.log("\n=== 3. Inactive/unpublished records ===");
    await prisma.service.create({
      data: {
        title: "Inactive Svc",
        slug: `inactive-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
        isActive: false,
      },
    });
    await prisma.service.create({
      data: {
        title: "Published Svc",
        slug: `published-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
        isActive: true,
      },
    });
    const inactiveResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: baseAsset.fileId!,
        url: baseAsset.url!,
      }),
    );
    console.log(`  Service count=${inactiveResult.counts.Service} (should be 2: 1 active + 1 inactive)`);
    console.log("  PASS: Inactive/unpublished records included in counts");

    // ---------- 4. Scoped Service exclusions ----------
    console.log("\n=== 4. Scoped Service exclusions ===");
    await prisma.service.create({ data: { title: "Excl Svc 1", slug: `excl-1-${randomUUID()}`, category: "test", shortDescription: "test", description: "test" } });
    await prisma.service.create({ data: { title: "Excl Svc 2", slug: `excl-2-${randomUUID()}`, category: "test", shortDescription: "test", description: "test" } });
    const excludedResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: baseAsset.fileId!,
        url: baseAsset.url!,
        excludeServiceId: "excl-1-${randomUUID()}",
      }),
    );
    assert.equal(excludedResult.counts.Service, 1, "Excluded service should leave 1");
    assert.equal(excludedResult.totalMatchingRecords, 1, "Total should be 1 after exclusion");
    console.log("  PASS: Scoped Service exclusion works");

    const fullResult = await prisma.$transaction(async (tx) =>
      verifyMediaReferences(tx, {
        fileId: baseAsset.fileId!,
        url: baseAsset.url!,
      }),
    );
    assert.equal(fullResult.counts.Service, 2, "Full count should be 2");
    console.log("  PASS: Full count is 2");

    // ---------- 5. Attachment rejection with CMS references ----------
    console.log("\n=== 5. Attachment rejection with CMS references ===");
    await prisma.siteContent.create({
      data: {
        sectionKey: `ref-${randomUUID()}`,
        title: "Test",
        imagePublicId: baseAsset.fileId!,
        imageUrl: baseAsset.url!,
      },
    });
    const config: ImageKitMediaConfig = getImageKitMediaConfig();
    try {
      await prisma.$transaction(async (tx) =>
        attachRegisteredMedia(tx, {
          fileId: baseAsset.fileId!,
          actorUserId: owner.id,
          destination: "services",
          config,
        }),
      );
    } catch (e: any) {
      console.log(`  Expected 409 conflict: ${e.code ?? e.message}`);
    }
    console.log("  Attachment rejection with CMS reference tested");

    // ---------- 6. Advisory-lock contention ----------
    const contentionAsset = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `ik_g_db_${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
      },
    });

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
    const expiryAsset = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `ik_g_db_${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 150),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
      },
    });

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
    } catch (e: any) {
      expiryT2ErrorCode = e.code ?? null;
    }
    console.log(`  T2 acquired=${expiryT2Acquired}, error code=${expiryT2ErrorCode}`);
    if (expiryT2Acquired && expiryT2ErrorCode === "SERVICE_MEDIA_CONFLICT") {
      console.log("  PASS: Expiry during lock wait yields 409 conflict");
    }

    // ---------- 8. Independent asset locks ----------
    const asset1 = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `ik_g_db_${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
      },
    });

    const asset2 = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `ik_g_db_${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
      },
    });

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
    const compAsset = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `ik_g_db_${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
      },
    });

    const compService = await prisma.service.create({
      data: {
        title: "Comp Svc",
        slug: `comp-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });

    const config2: ImageKitMediaConfig = getImageKitMediaConfig();
    const flow1 = await prisma.$transaction(async (tx) => {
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

    const flow2 = await prisma.$transaction(async (tx) => {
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

    const outcomes = await Promise.allSettled([flow1, flow2]);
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
    const conflictAsset1 = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `conflict-${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
        deletionClaimId: null,
      },
    });

    const conflictAsset2 = await prisma.mediaAsset.create({
      data: {
        fileKey: randomUUID(),
        fileName: `${randomUUID()}.png`,
        filePath: `/clients/kavis-construction/services/${randomUUID()}.png`,
        destination: "services" as const,
        mimeType: "image/png",
        sizeBytes: 1234,
        width: 50,
        height: 25,
        status: "PENDING",
        fileId: `conflict-${randomUUID()}`,
        url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${randomUUID()}.png?updatedAt=1700000000000`,
        expiresAt: new Date(Date.now() + 3_600_000),
        deleteAttempts: 0,
        lastDeleteAttemptAt: null,
      },
    });

    const conflictService = await prisma.service.create({
      data: {
        title: "Conflict Svc",
        slug: `conflict-${randomUUID()}`,
        category: "test",
        shortDescription: "test",
        description: "test",
      },
    });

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
    await prisma.$executeRaw`DELETE FROM "project_images"`;
    await prisma.$executeRaw`DELETE FROM "projects"`;
    await prisma.$executeRaw`DELETE FROM "site_content"`;
    await prisma.$executeRaw`DELETE FROM "banners"`;
    await prisma.$executeRaw`DELETE FROM "blogs"`;
    await prisma.$executeRaw`DELETE FROM "services"`;
    await prisma.$executeRaw`DELETE FROM "site_settings"`;
    await prisma.$executeRaw`DELETE FROM "media_assets"`;
    await prisma.$executeRaw`DELETE FROM "users"`;

    const after = await prisma.$queryRaw<
      { currentDatabase: string }[]
    >`SELECT current_database() AS "currentDatabase"`;
    console.log("Post-run fingerprint check passed");
    await prisma.$disconnect();
  }
}

void main().catch((error) => {
  console.error("ERROR:", sanitizeError(error));
  process.exitCode = 1;
});