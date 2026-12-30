import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import {
  captureTableFingerprints,
  createDbTestHarness,
  sanitizeError,
} from "./db-test-harness";
import type { MediaAsset, PrismaClient } from "../src/generated/prisma/client";
import type {
  MediaCleanupAnomalyCode,
  MediaCleanupProvider,
  MediaCleanupProviderOptions,
  MediaCleanupReport,
} from "../src/lib/media/media-cleanup.impl";

type StoredFile = {
  fileId: string;
  filePath: string;
  name: string;
  url: string;
  size: number;
  width: number;
  height: number;
};

type MockBehavior = {
  onDelete?: (
    fileId: string,
    options: MediaCleanupProviderOptions,
    store: Map<string, StoredFile>,
  ) => Promise<unknown> | unknown;
  onGet?: (
    fileId: string,
    options: MediaCleanupProviderOptions,
    store: Map<string, StoredFile>,
  ) => Promise<unknown> | unknown;
};

type MockProviderBundle = {
  provider: MediaCleanupProvider;
  deletes: string[];
  gets: string[];
};

function httpError(status: number, message?: string): Error {
  const error = new Error(message ?? `HTTP ${status}`);
  error.name = status === 404 ? "NotFoundError" : "APIError";
  return Object.assign(error, { status, statusCode: status });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function entryForAsset(asset: MediaAsset): StoredFile {
  assert.ok(asset.fileId !== null);
  assert.ok(asset.url !== null);
  return {
    fileId: asset.fileId,
    filePath: asset.filePath,
    name: asset.fileName,
    url: asset.url,
    size: asset.sizeBytes,
    width: asset.width,
    height: asset.height,
  };
}

function makeMockProvider(
  store: Map<string, StoredFile>,
  behavior: MockBehavior = {},
): MockProviderBundle {
  const deletes: string[] = [];
  const gets: string[] = [];
  const provider: MediaCleanupProvider = {
    async delete(fileId, options) {
      deletes.push(fileId);
      if (behavior.onDelete) {
        return behavior.onDelete(fileId, options, store);
      }
      store.delete(fileId);
      return undefined;
    },
    async get(fileId, options) {
      gets.push(fileId);
      if (behavior.onGet) {
        return behavior.onGet(fileId, options, store);
      }
      const entry = store.get(fileId);
      if (!entry) {
        throw httpError(404, "File not found");
      }
      return { ...entry };
    },
  };
  return { provider, deletes, gets };
}

function seedStore(store: Map<string, StoredFile>, assets: readonly MediaAsset[]): void {
  for (const asset of assets) {
    if (asset.fileId !== null) {
      store.set(asset.fileId, entryForAsset(asset));
    }
  }
}

function defaultGet(fileId: string, store: Map<string, StoredFile>): StoredFile {
  const entry = store.get(fileId);
  if (!entry) {
    throw httpError(404, "File not found");
  }
  return { ...entry };
}

function withoutUpdatedAt<T extends { updatedAt: Date }>(row: T): Omit<T, "updatedAt"> {
  const copy: Partial<T> = { ...row };
  delete copy.updatedAt;
  return copy as Omit<T, "updatedAt">;
}

function anomalyCodesFor(
  report: MediaCleanupReport,
  assetId: string,
): MediaCleanupAnomalyCode[] {
  return report.anomalies
    .filter((a) => a.assetId === assetId)
    .map((a) => a.code);
}

function findItem(report: MediaCleanupReport, assetId: string) {
  const item = report.items.find((entry) => entry.assetId === assetId);
  assert.ok(item, `expected report item for asset ${assetId}`);
  return item;
}

async function main(): Promise<void> {
  const h = await createDbTestHarness();
  const {
    prisma,
    tracked,
    cleanupErrors,
    captureFingerprint,
    verifyTarget,
    makeAssetFixture,
    createUser,
    createAsset,
    requireFileId,
    acquireMediaAssetAdvisoryLock,
    SYNTHETIC_CONFIG,
    cleanup,
    MediaAttachmentError,
    attachRegisteredMedia,
    inputFor,
    runSerializable,
  } = h;

  await verifyTarget();

  const baseline = await captureFingerprint();
  assert.equal(baseline.users.count, 0);
  assert.equal(baseline.media_assets.count, 0);
  assert.equal(baseline.services.count, 0);
  assert.equal(baseline.site_content.count, 0);
  assert.equal(baseline.banners.count, 0);
  assert.equal(baseline.projects.count, 0);
  assert.equal(baseline.project_images.count, 0);
  assert.equal(baseline.blogs.count, 0);
  assert.equal(baseline.site_settings.count, 0);
  assert.equal(baseline.reviews.count, 0);
  assert.equal(baseline.enquiries.count, 0);
  assert.equal(baseline.login_rate_limits.count, 15);
  console.log("Baseline fingerprint verified:", JSON.stringify(baseline));

  const baselineIds = {
    projectImage: (await prisma.projectImage.findMany({ select: { id: true } })).map((r) => r.id),
    project: (await prisma.project.findMany({ select: { id: true } })).map((r) => r.id),
    siteContent: (await prisma.siteContent.findMany({ select: { id: true } })).map((r) => r.id),
    banner: (await prisma.banner.findMany({ select: { id: true } })).map((r) => r.id),
    blog: (await prisma.blog.findMany({ select: { id: true } })).map((r) => r.id),
    enquiry: (await prisma.enquiry.findMany({ select: { id: true } })).map((r) => r.id),
    service: (await prisma.service.findMany({ select: { id: true } })).map((r) => r.id),
    siteSettings: (await prisma.siteSettings.findMany({ select: { id: true } })).map((r) => r.id),
    mediaAsset: (await prisma.mediaAsset.findMany({ select: { id: true } })).map((r) => r.id),
    user: (await prisma.user.findMany({ select: { id: true } })).map((r) => r.id),
  };

  const { PrismaClient } = await import("../src/generated/prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { runMediaLifecycleCleanup, MediaCleanupError } = await import(
    "../src/lib/media/media-cleanup"
  );
  const { Prisma } = await import("../src/generated/prisma/client");

  const extraClients: PrismaClient[] = [];
  const tempPaths: string[] = [];
  const makeExtraDb = (): PrismaClient => {
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL as string }),
      log: ["error"],
    });
    extraClients.push(client);
    return client;
  };

  const db2 = makeExtraDb();
  const db3 = makeExtraDb();

  let passedGroups = 0;
  function pass(label: string): void {
    passedGroups += 1;
    console.log(`PASS [${passedGroups}]: ${label}`);
  }

  async function sweepNonBaselineRows(): Promise<void> {
    await prisma.projectImage.deleteMany({ where: { id: { notIn: baselineIds.projectImage } } });
    await prisma.project.deleteMany({ where: { id: { notIn: baselineIds.project } } });
    await prisma.siteContent.deleteMany({ where: { id: { notIn: baselineIds.siteContent } } });
    await prisma.banner.deleteMany({ where: { id: { notIn: baselineIds.banner } } });
    await prisma.blog.deleteMany({ where: { id: { notIn: baselineIds.blog } } });
    await prisma.enquiry.deleteMany({ where: { id: { notIn: baselineIds.enquiry } } });
    await prisma.service.deleteMany({ where: { id: { notIn: baselineIds.service } } });
    await prisma.siteSettings.deleteMany({ where: { id: { notIn: baselineIds.siteSettings } } });
    await prisma.mediaAsset.deleteMany({ where: { id: { notIn: baselineIds.mediaAsset } } });
    await prisma.user.deleteMany({ where: { id: { notIn: baselineIds.user } } });
  }

  async function resetAndVerify(contextLabel: string): Promise<void> {
    await cleanup();
    await sweepNonBaselineRows();
    const current = await captureFingerprint();
    assert.deepEqual(current, baseline, `fingerprint not restored after ${contextLabel}`);
  }

  async function clearAssetsOnly(): Promise<void> {
    await prisma.mediaAsset.deleteMany({
      where: { id: { notIn: baselineIds.mediaAsset } },
    });
    assert.equal(
      await prisma.mediaAsset.count({ where: { id: { notIn: baselineIds.mediaAsset } } }),
      0,
    );
  }

  async function probeAdvisoryLockFree(
    client: PrismaClient,
    assetId: string,
  ): Promise<boolean> {
    return client.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ acquired: boolean }[]>(
        Prisma.sql`SELECT pg_try_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${assetId}::text, 0)) AS acquired`,
      );
      return rows[0].acquired;
    });
  }

  type CmsModelName =
    | "SiteContent"
    | "Banner"
    | "Service"
    | "Project"
    | "ProjectImage"
    | "Blog"
    | "SiteSettings";

  const NON_MATCHING_URL =
    "https://ik.imagekit.io/saifdev/clients/kavis-construction/services/non-matching-other.png";
  const NON_MATCHING_ID = "ik_non_matching_other_id";

  async function createCmsReference(
    model: CmsModelName,
    fields: { publicId: string | null; url: string | null },
  ): Promise<{ sourceId: string | number }> {
    switch (model) {
      case "SiteContent": {
        const id = randomUUID();
        await prisma.siteContent.create({
          data: {
            id,
            sectionKey: `b2-ref-${randomUUID()}`,
            title: "B2 Reference",
            imagePublicId: fields.publicId,
            imageUrl: fields.url,
          },
        });
        tracked.siteContentIds.add(id);
        return { sourceId: id };
      }
      case "Banner": {
        const id = randomUUID();
        await prisma.banner.create({
          data: {
            id,
            title: "B2 Banner",
            imageUrl: fields.url ?? NON_MATCHING_URL,
            imagePublicId: fields.publicId ?? NON_MATCHING_ID,
            altText: "B2 banner alt",
          },
        });
        tracked.bannerIds.add(id);
        return { sourceId: id };
      }
      case "Service": {
        const id = randomUUID();
        await prisma.service.create({
          data: {
            id,
            title: "B2 Service",
            slug: `b2-service-${randomUUID()}`,
            category: "test",
            shortDescription: "short",
            description: "desc",
            imagePublicId: fields.publicId,
            imageUrl: fields.url,
          },
        });
        tracked.serviceIds.add(id);
        return { sourceId: id };
      }
      case "Project": {
        const id = randomUUID();
        await prisma.project.create({
          data: {
            id,
            title: "B2 Project",
            slug: `b2-project-${randomUUID()}`,
            description: "desc",
            coverImagePublicId: fields.publicId,
            coverImageUrl: fields.url,
          },
        });
        tracked.projectIds.add(id);
        return { sourceId: id };
      }
      case "ProjectImage": {
        const projectId = randomUUID();
        await prisma.project.create({
          data: {
            id: projectId,
            title: "B2 Parent Project",
            slug: `b2-parent-${randomUUID()}`,
            description: "desc",
          },
        });
        tracked.projectIds.add(projectId);
        const id = randomUUID();
        await prisma.projectImage.create({
          data: {
            id,
            projectId,
            imageUrl: fields.url ?? NON_MATCHING_URL,
            imagePublicId: fields.publicId ?? NON_MATCHING_ID,
          },
        });
        tracked.projectImageIds.add(id);
        return { sourceId: id };
      }
      case "Blog": {
        const id = randomUUID();
        await prisma.blog.create({
          data: {
            id,
            title: "B2 Blog",
            slug: `b2-blog-${randomUUID()}`,
            excerpt: "excerpt",
            content: "content",
            imagePublicId: fields.publicId,
            imageUrl: fields.url,
          },
        });
        tracked.blogIds.add(id);
        return { sourceId: id };
      }
      case "SiteSettings": {
        const id = 1;
        await prisma.siteSettings.create({
          data: {
            id,
            businessName: "B2 Settings",
            phone: "+10000000000",
            whatsappNumber: "+10000000000",
            email: "b2@example.invalid",
            address: "B2 address",
            logoPublicId: fields.publicId,
            logoUrl: fields.url,
          },
        });
        tracked.siteSettingsIds.add(id);
        return { sourceId: id };
      }
    }
  }

  const repoRoot = process.cwd().replace(/\\/g, "/");
  const tsxCli = path.join(process.cwd(), "node_modules/tsx/dist/cli.mjs");

  function runTsxScript(
    scriptPath: string,
    args: string[],
    envOverrides: Record<string, string>,
  ) {
    return spawnSync(
      process.execPath,
      [tsxCli, "--conditions=react-server", scriptPath, ...args],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          TSX_TSCONFIG_PATH: path.join(process.cwd(), "tsconfig.json"),
          ...envOverrides,
        },
        encoding: "utf8",
        timeout: 45_000,
        maxBuffer: 16 * 1024 * 1024,
      },
    );
  }

  let testFailure: unknown = null;

  try {
    const baseDeps = { db: prisma, config: SYNTHETIC_CONFIG };

    {
      const asset = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const store = new Map<string, StoredFile>();
      seedStore(store, [asset]);
      const mock = makeMockProvider(store);
      const rowBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });

      const invalidOptions = [
        { batchSize: 0 },
        { batchSize: -1 },
        { batchSize: 21 },
        { batchSize: 1.5 },
        { batchSize: Number.NaN },
        { batchSize: Number.POSITIVE_INFINITY },
        { staleClaimMs: 0 },
        { staleClaimMs: -10 },
        { providerTimeoutMs: 0 },
        { providerTimeoutMs: Number.NaN },
        { staleClaimMs: 1000, providerTimeoutMs: 1000 },
        { staleClaimMs: 500, providerTimeoutMs: 1000 },
      ];

      for (const opts of invalidOptions) {
        let caught: unknown = null;
        try {
          await runMediaLifecycleCleanup(
            { ...opts, dryRun: false },
            { ...baseDeps, provider: mock.provider },
          );
        } catch (error) {
          caught = error;
        }
        assert.ok(
          caught instanceof MediaCleanupError,
          `expected MediaCleanupError for ${JSON.stringify(opts)}`,
        );
        assert.equal(
          (caught as InstanceType<typeof MediaCleanupError>).code,
          "MEDIA_CLEANUP_INVALID_INPUT",
        );
      }

      const rowAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
      assert.deepEqual(rowAfter, rowBefore);
      assert.equal(mock.deletes.length, 0);
      assert.equal(mock.gets.length, 0);
      assert.equal(store.size, 1);
      await resetAndVerify("group 1 option validation");
      pass("Option validation rejects invalid batch sizes (>20, <1, non-integer, NaN), non-positive limits, and staleClaimMs <= providerTimeoutMs before DB/provider side effects");
    }

    {
      const cleanDp = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const cleanExpired = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 60_000),
      });
      const freshPending = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() + 3_600_000),
      });
      const referenced = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      await createCmsReference("Service", {
        publicId: requireFileId(referenced),
        url: null,
      });
      const invalidPath = `/_testing/${makeAssetFixture().fileName}`;
      const invalid = await createAsset({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: invalidPath,
        url: `https://ik.imagekit.io/saifdev${invalidPath}`,
      });
      const exhausted = await createAsset({
        status: "DELETE_PENDING",
        expiresAt: null,
        deleteAttempts: 3,
        lastDeleteAttemptAt: new Date(Date.now() - 60_000),
      });

      const fixtures = [cleanDp, cleanExpired, freshPending, referenced, invalid, exhausted];
      const rowsBefore = await prisma.mediaAsset.findMany({ orderBy: { id: "asc" } });
      const fingerprintBefore = await captureFingerprint();
      const store = new Map<string, StoredFile>();
      seedStore(store, fixtures);
      const mock = makeMockProvider(store);

      const defaultReport = await runMediaLifecycleCleanup(undefined, {
        ...baseDeps,
        provider: mock.provider,
      });
      assert.equal(defaultReport.dryRun, true);
      assert.equal(defaultReport.batchSize, 20);
      assert.equal(defaultReport.maxDeleteAttempts, 3);
      assert.equal(defaultReport.selected, 5);
      assert.equal(defaultReport.counts.planned, 2);
      assert.equal(defaultReport.counts.skipped_referenced, 1);
      assert.equal(defaultReport.counts.skipped_invalid_identity, 1);
      assert.equal(defaultReport.counts.retry_exhausted, 1);
      assert.equal(defaultReport.providerDeleteCalls, 0);
      assert.equal(defaultReport.providerGetCalls, 0);
      assert.equal(mock.deletes.length, 0);
      assert.equal(mock.gets.length, 0);
      assert.equal(findItem(defaultReport, cleanDp.id).plannedAction, "delete");
      assert.equal(findItem(defaultReport, cleanExpired.id).plannedAction, "delete");
      assert.ok(!defaultReport.items.some((i) => i.assetId === freshPending.id));
      assert.deepEqual(anomalyCodesFor(defaultReport, referenced.id), [
        "REFERENCED_ASSET_PROTECTED",
      ]);
      assert.deepEqual(anomalyCodesFor(defaultReport, invalid.id), [
        "INVALID_REGISTERED_IDENTITY",
      ]);
      assert.deepEqual(anomalyCodesFor(defaultReport, exhausted.id), [
        "DELETE_RETRY_EXHAUSTED",
      ]);

      const noProviderReport = await runMediaLifecycleCleanup(
        { dryRun: true },
        { db: prisma, config: SYNTHETIC_CONFIG },
      );
      assert.equal(noProviderReport.dryRun, true);
      assert.equal(noProviderReport.providerDeleteCalls, 0);
      assert.equal(noProviderReport.providerGetCalls, 0);

      const rowsAfter = await prisma.mediaAsset.findMany({ orderBy: { id: "asc" } });
      assert.deepEqual(rowsAfter, rowsBefore);
      assert.deepEqual(await captureFingerprint(), fingerprintBefore);
      await resetAndVerify("group 2 dry-run");
      pass("Default dry-run (omitted options/dryRun and without injected provider) performs zero mutations and zero provider calls while reporting planned actions and anomalies");
    }

    {
      const dpRows: MediaAsset[] = [];
      const pRows: MediaAsset[] = [];
      for (let i = 0; i < 30; i += 1) {
        dpRows.push(await createAsset({ status: "DELETE_PENDING", expiresAt: null }));
      }
      for (let i = 0; i < 5; i += 1) {
        pRows.push(
          await createAsset({
            status: "PENDING",
            expiresAt: new Date(Date.now() - 120_000),
          }),
        );
      }
      const allSeeded = [...dpRows, ...pRows];
      const store = new Map<string, StoredFile>();
      seedStore(store, allSeeded);
      const mock = makeMockProvider(store);

      const dryReport = await runMediaLifecycleCleanup(undefined, {
        ...baseDeps,
        provider: mock.provider,
      });
      assert.equal(dryReport.selected, 20);
      assert.equal(dryReport.items.length, 20);
      assert.equal(dryReport.counts.planned, 20);
      assert.equal(dryReport.scanned.deletePending, 20);
      assert.equal(dryReport.scanned.expiredPending, 5);
      assert.equal(mock.deletes.length, 0);

      const exec1 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(exec1.dryRun, false);
      assert.equal(exec1.selected, 20);
      assert.equal(exec1.counts.deleted, 20);
      assert.equal(exec1.providerDeleteCalls, 20);
      assert.equal(mock.deletes.length, 20);

      const exec2 = await runMediaLifecycleCleanup(
        { dryRun: false, batchSize: 20 },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(exec2.selected, 15);
      assert.equal(exec2.counts.deleted, 15);
      assert.equal(exec2.providerDeleteCalls, 15);
      assert.equal(mock.deletes.length, 35);
      assert.equal(new Set(mock.deletes).size, 35);
      assert.equal(store.size, 0);

      const remaining = await prisma.mediaAsset.count({
        where: {
          id: { in: allSeeded.map((r) => r.id) },
          NOT: { status: "DELETED" },
        },
      });
      assert.equal(remaining, 0);
      await resetAndVerify("group 3 batch cap 20");
      pass("Batch limit defaults to 20 and caps mixed status pools at 20 total candidates across runs");
    }

    {
      const uploader = await createUser();
      const dp = await createAsset({
        status: "DELETE_PENDING",
        expiresAt: null,
        uploadedById: uploader.id,
      });
      const expiredP = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 30_000),
        uploadedById: uploader.id,
      });
      const futureP = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() + 600_000),
      });
      const nullExpP = await createAsset({ status: "PENDING", expiresAt: null });
      const uploading = await createAsset({
        status: "UPLOADING",
        expiresAt: new Date(Date.now() - 60_000),
      });
      const cleanAttached = await createAsset({
        status: "ATTACHED",
        expiresAt: null,
        uploadedById: uploader.id,
      });
      const deleted = await createAsset({
        status: "DELETED",
        expiresAt: null,
        deletedAt: new Date(),
      });
      const activeDeleting = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(),
      });

      const untouched = [futureP, nullExpP, uploading, cleanAttached, deleted, activeDeleting];
      const untouchedBefore = await prisma.mediaAsset.findMany({
        where: { id: { in: untouched.map((r) => r.id) } },
        orderBy: { id: "asc" },
      });

      const store = new Map<string, StoredFile>();
      seedStore(store, [dp, expiredP, ...untouched]);
      const mock = makeMockProvider(store);

      const report = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );

      assert.equal(report.counts.deleted, 2);
      assert.equal(report.providerDeleteCalls, 2);
      assert.equal(report.providerGetCalls, 2);
      assert.ok(!report.items.some((i) => untouched.some((u) => u.id === i.assetId)));
      assert.equal(report.scanned.activeDeletingSkipped, 1);
      assert.equal(report.anomalies.length, 0);

      const dpAfter = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: dp.id } });
      const expAfter = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: expiredP.id },
      });
      for (const row of [dpAfter, expAfter]) {
        assert.equal(row.status, "DELETED");
        assert.ok(row.deletedAt instanceof Date);
        assert.equal(row.expiresAt, null);
        assert.equal(row.deleteAttempts, 1);
        assert.ok(row.lastDeleteAttemptAt instanceof Date);
      }
      assert.equal(store.has(requireFileId(dp)), false);
      assert.equal(store.has(requireFileId(expiredP)), false);

      const untouchedAfter = await prisma.mediaAsset.findMany({
        where: { id: { in: untouched.map((r) => r.id) } },
        orderBy: { id: "asc" },
      });
      assert.deepEqual(untouchedAfter, untouchedBefore);

      for (const deletedRow of [dpAfter, expAfter]) {
        await assert.rejects(
          runSerializable((tx) =>
            attachRegisteredMedia(
              tx,
              inputFor(deletedRow, uploader.id),
            ),
          ),
          (error: unknown) =>
            error instanceof MediaAttachmentError &&
            error.code === "SERVICE_MEDIA_CONFLICT" &&
            error.status === 409,
        );
      }

      await resetAndVerify("group 4 eligible deletion");
      pass("Execute deletes eligible DELETE_PENDING and expired PENDING; preserves non-expired PENDING, UPLOADING, clean ATTACHED, DELETED, and active DELETING; attachment guard rejects DELETED");
    }

    {
      const now = Date.now();
      const rowsToCreate: Partial<Parameters<typeof createAsset>[0]>[] = [];
      const p1 = `/outside-root/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: p1,
        url: `https://ik.imagekit.io/saifdev${p1}`,
      });
      const p2 = `/clients/kavis-construction/_testing/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: p2,
        url: `https://ik.imagekit.io/saifdev${p2}`,
      });

      const mismatchedFileName = `not-key-${makeAssetFixture().fileName}`;
      const mismatchedPath = `/clients/kavis-construction/services/${mismatchedFileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        fileName: mismatchedFileName,
        filePath: mismatchedPath,
        url: `https://ik.imagekit.io/saifdev${mismatchedPath}`,
      });
      rowsToCreate.push({ status: "DELETE_PENDING", expiresAt: null, fileId: null });
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        fileId: " padded-file-id ",
      });

      const longQueryUrlPath = `/clients/kavis-construction/services/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: longQueryUrlPath,
        url: `https://ik.imagekit.io/saifdev${longQueryUrlPath}?updatedAt=${"1".repeat(2100)}`,
      });

      const wrongOriginPath = `/clients/kavis-construction/services/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: wrongOriginPath,
        url: `https://other.example.invalid/saifdev${wrongOriginPath}`,
      });

      const httpUrlPath = `/clients/kavis-construction/services/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: httpUrlPath,
        url: `http://ik.imagekit.io/saifdev${httpUrlPath}`,
      });

      const badQueryPath = `/clients/kavis-construction/services/${makeAssetFixture().fileName}`;
      rowsToCreate.push({
        status: "DELETE_PENDING",
        expiresAt: null,
        filePath: badQueryPath,
        url: `https://ik.imagekit.io/saifdev${badQueryPath}?updatedAt=1700000000000&extra=1`,
      });

      const inconsistent1 = await createAsset({
        status: "DELETE_PENDING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(now - 1000),
      });
      const inconsistent2 = await createAsset({
        status: "PENDING",
        expiresAt: new Date(now - 1000),
        deletionClaimedAt: new Date(now - 1000),
      });

      const invalidRows: MediaAsset[] = [];
      for (const overrides of rowsToCreate) {
        invalidRows.push(await createAsset(overrides));
      }
      const allProtected = [...invalidRows, inconsistent1, inconsistent2];
      const beforeRows = await prisma.mediaAsset.findMany({
        where: { id: { in: allProtected.map((r) => r.id) } },
        orderBy: { id: "asc" },
      });

      const store = new Map<string, StoredFile>();
      seedStore(store, allProtected);
      const storeSizeBefore = store.size;
      assert.equal(storeSizeBefore, allProtected.length - 1);
      const mock = makeMockProvider(store);

      const dry = await runMediaLifecycleCleanup(
        { dryRun: true },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(dry.providerDeleteCalls, 0);
      assert.equal(dry.providerGetCalls, 0);
      for (const row of invalidRows) {
        assert.equal(findItem(dry, row.id).outcome, "skipped_invalid_identity");
        assert.deepEqual(anomalyCodesFor(dry, row.id), ["INVALID_REGISTERED_IDENTITY"]);
      }
      for (const row of [inconsistent1, inconsistent2]) {
        assert.equal(findItem(dry, row.id).outcome, "skipped_ineligible");
        assert.deepEqual(anomalyCodesFor(dry, row.id), ["INCONSISTENT_CLAIM_STATE"]);
      }

      const exec = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(exec.providerDeleteCalls, 0);
      assert.equal(exec.providerGetCalls, 0);
      assert.equal(mock.deletes.length, 0);
      assert.equal(mock.gets.length, 0);
      assert.equal(store.size, storeSizeBefore);
      for (const row of invalidRows) {
        assert.equal(findItem(exec, row.id).outcome, "skipped_invalid_identity");
        assert.deepEqual(anomalyCodesFor(exec, row.id), ["INVALID_REGISTERED_IDENTITY"]);
      }
      for (const row of [inconsistent1, inconsistent2]) {
        assert.equal(findItem(exec, row.id).outcome, "skipped_ineligible");
        assert.deepEqual(anomalyCodesFor(exec, row.id), ["INCONSISTENT_CLAIM_STATE"]);
      }

      const afterRows = await prisma.mediaAsset.findMany({
        where: { id: { in: allProtected.map((r) => r.id) } },
        orderBy: { id: "asc" },
      });
      assert.equal(afterRows.length, beforeRows.length);
      for (let i = 0; i < beforeRows.length; i += 1) {
        assert.deepEqual(withoutUpdatedAt(afterRows[i]), withoutUpdatedAt(beforeRows[i]));
        assert.ok(afterRows[i].updatedAt.getTime() > beforeRows[i].updatedAt.getTime());
      }
      await resetAndVerify("group 5 identity and claim anomalies");
      pass("Strict identity (10 invalid variants including URL>2048 chars) and inconsistent claim state anomalies are never deleted, never sent to provider, and rotate only updatedAt");
    }

    {
      const models: CmsModelName[] = [
        "SiteContent",
        "Banner",
        "Service",
        "Project",
        "ProjectImage",
        "Blog",
        "SiteSettings",
      ];
      const protectedAssets: Array<{
        model: CmsModelName;
        asset: MediaAsset;
        matchBy: "fileId" | "url";
      }> = [];

      for (let index = 0; index < models.length; index += 1) {
        const model = models[index];
        const status =
          index % 3 === 0
            ? "DELETE_PENDING"
            : index % 3 === 1
              ? "PENDING"
              : "DELETING";
        const oldDate = new Date(Date.now() - 10 * 60_000);
        const asset = await createAsset({
          status,
          expiresAt:
            status === "PENDING" ? new Date(Date.now() - 60_000) : null,
          ...(status === "DELETING"
            ? {
                deletionClaimId: randomUUID(),
                deletionClaimedAt: oldDate,
                deleteAttempts: 1,
                lastDeleteAttemptAt: oldDate,
              }
            : {}),
        });
        const matchBy: "fileId" | "url" = index % 2 === 0 ? "fileId" : "url";
        await createCmsReference(model, {
          publicId: matchBy === "fileId" ? requireFileId(asset) : null,
          url: matchBy === "url" ? asset.url : null,
        });
        protectedAssets.push({ model, asset, matchBy });
      }

      const ids = protectedAssets.map((entry) => entry.asset.id);
      const beforeRows = await prisma.mediaAsset.findMany({
        where: { id: { in: ids } },
        orderBy: { id: "asc" },
      });
      const store = new Map<string, StoredFile>();
      seedStore(
        store,
        protectedAssets.map((entry) => entry.asset),
      );
      const mock = makeMockProvider(store);

      const dry = await runMediaLifecycleCleanup(undefined, {
        ...baseDeps,
        provider: mock.provider,
      });
      assert.equal(dry.counts.planned, 0);
      assert.equal(dry.counts.skipped_referenced, 7);
      assert.equal(dry.providerDeleteCalls, 0);
      assert.equal(dry.providerGetCalls, 0);

      const exec = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(exec.counts.skipped_referenced, 7);
      assert.equal(exec.counts.deleted, 0);
      assert.equal(exec.providerDeleteCalls, 0);
      assert.equal(exec.providerGetCalls, 0);
      assert.equal(mock.deletes.length, 0);
      assert.equal(mock.gets.length, 0);
      assert.equal(store.size, 7);

      for (const { model, asset } of protectedAssets) {
        assert.equal(findItem(exec, asset.id).outcome, "skipped_referenced");
        const anomaly = exec.anomalies.find(
          (a) => a.assetId === asset.id && a.code === "REFERENCED_ASSET_PROTECTED",
        );
        assert.ok(anomaly, `expected REFERENCED_ASSET_PROTECTED anomaly for ${model}`);
        assert.equal(anomaly.referenceCounts?.[model], 1);
      }

      const afterRows = await prisma.mediaAsset.findMany({
        where: { id: { in: ids } },
        orderBy: { id: "asc" },
      });
      assert.equal(afterRows.length, beforeRows.length);
      for (let i = 0; i < beforeRows.length; i += 1) {
        assert.deepEqual(withoutUpdatedAt(afterRows[i]), withoutUpdatedAt(beforeRows[i]));
        assert.ok(afterRows[i].updatedAt.getTime() > beforeRows[i].updatedAt.getTime());
      }
      await resetAndVerify("group 6 all seven CMS reference sources");
      pass("Reference protection across all 7 CMS models (fileId and URL matches, DELETE_PENDING/expired PENDING/stale DELETING) blocks provider calls and changes only updatedAt");
    }

    {
      const cleanAttached = await createAsset({
        status: "ATTACHED",
        expiresAt: null,
        deleteAttempts: 0,
      });
      const attachedAttempts = await createAsset({
        status: "ATTACHED",
        expiresAt: null,
        deleteAttempts: 2,
        lastDeleteAttemptAt: new Date(),
      });
      const attachedExpiry = await createAsset({
        status: "ATTACHED",
        expiresAt: new Date(Date.now() + 60_000),
        deleteAttempts: 0,
      });
      const attachedClaim = await createAsset({
        status: "ATTACHED",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(),
      });

      const legacyBanner = await createCmsReference("Banner", {
        publicId: "legacy_imagekit_public_id_001",
        url: "https://ik.imagekit.io/legacy-account/legacy/banner-old.png",
      });
      const legacyProject = await createCmsReference("Project", {
        publicId: null,
        url: "https://res.cloudinary.com/legacy-cloud/image/upload/v1/projects/old.jpg",
      });
      const legacySettings = await createCmsReference("SiteSettings", {
        publicId: "legacy_logo_public_id",
        url: "https://cdn.example.invalid/logo.png",
      });

      const store = new Map<string, StoredFile>();
      const cleanEligible = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      seedStore(store, [cleanEligible]);
      store.set("legacy_imagekit_public_id_001", {
        fileId: "legacy_imagekit_public_id_001",
        filePath: "/legacy/banner-old.png",
        name: "banner-old.png",
        url: "https://ik.imagekit.io/legacy-account/legacy/banner-old.png",
        size: 100,
        width: 50,
        height: 50,
      });
      const mock = makeMockProvider(store);

      const report = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );

      assert.equal(report.counts.deleted, 1);
      assert.equal(findItem(report, cleanEligible.id).outcome, "deleted");
      assert.equal(report.providerDeleteCalls, 1);
      assert.deepEqual(mock.deletes, [requireFileId(cleanEligible)]);
      assert.deepEqual(mock.gets, [requireFileId(cleanEligible)]);

      for (const attachedId of [attachedAttempts.id, attachedExpiry.id, attachedClaim.id]) {
        assert.deepEqual(anomalyCodesFor(report, attachedId), [
          "UNEXPECTED_ATTACHED_STATE",
        ]);
      }
      assert.equal(
        report.anomalies.filter((a) => a.assetId === cleanAttached.id).length,
        0,
      );
      assert.ok(
        report.anomalies.some(
          (a) =>
            a.code === "UNREGISTERED_CMS_REFERENCE" &&
            a.source === "Banner" &&
            a.sourceId === String(legacyBanner.sourceId),
        ),
      );
      assert.ok(
        report.anomalies.some(
          (a) =>
            a.code === "UNREGISTERED_CMS_REFERENCE" &&
            a.source === "Project" &&
            a.sourceId === String(legacyProject.sourceId),
        ),
      );
      assert.ok(
        report.anomalies.some(
          (a) =>
            a.code === "UNREGISTERED_CMS_REFERENCE" &&
            a.source === "SiteSettings" &&
            a.sourceId === String(legacySettings.sourceId),
        ),
      );
      assert.ok(!mock.deletes.includes("legacy_imagekit_public_id_001"));
      assert.ok(store.has("legacy_imagekit_public_id_001"));
      await resetAndVerify("group 7 attached and legacy anomalies");
      pass("ATTACHED rows never selected (unexpected ATTACHED states reported as anomalies, clean ATTACHED unflagged); legacy unregistered CMS references reported and never sent to provider");
    }

    {
      const dp = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const store = new Map<string, StoredFile>();
      seedStore(store, [dp]);
      let sawDeleteOutsideTx = false;
      const mock = makeMockProvider(store, {
        onDelete: async (fileId, options) => {
          assert.equal(options.maxRetries, 0);
          assert.equal(typeof options.timeout, "number");
          assert.ok(options.signal instanceof AbortSignal);
          assert.equal(options.signal.aborted, false);

          const observed = await db2.mediaAsset.findUniqueOrThrow({
            where: { id: dp.id },
          });
          assert.equal(observed.status, "DELETING");
          assert.ok(observed.deletionClaimId !== null);
          assert.equal(observed.deleteAttempts, 1);

          assert.equal(
            await probeAdvisoryLockFree(db2, dp.id),
            true,
            "advisory lock must be released during provider delete",
          );

          sawDeleteOutsideTx = true;
          store.delete(fileId);
          return undefined;
        },
      });

      const report = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(sawDeleteOutsideTx, true);
      assert.equal(report.counts.deleted, 1);
      assert.equal(report.providerDeleteCalls, 1);

      const stale = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(Date.now() - 10 * 60_000),
        deleteAttempts: 2,
        lastDeleteAttemptAt: new Date(Date.now() - 10 * 60_000),
      });
      seedStore(store, [stale]);
      let sawGetOutsideTx = false;
      const staleMock = makeMockProvider(store, {
        onGet: async (fileId) => {
          const observed = await db3.mediaAsset.findUniqueOrThrow({
            where: { id: stale.id },
          });
          assert.equal(observed.status, "DELETING");
          assert.ok(observed.deletionClaimId !== null);
          assert.notEqual(observed.deletionClaimId, stale.deletionClaimId);
          assert.equal(
            await probeAdvisoryLockFree(db3, stale.id),
            true,
            "advisory lock must be released during stale provider get",
          );
          sawGetOutsideTx = true;
          const entry = store.get(fileId);
          if (!entry) throw httpError(404);
          return { ...entry };
        },
      });
      const staleReport = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: staleMock.provider },
      );
      assert.equal(sawGetOutsideTx, true);
      assert.equal(staleReport.counts.deleted, 1);
      assert.equal(staleReport.providerGetCalls, 1);
      assert.equal(staleReport.providerDeleteCalls, 1);

      await resetAndVerify("group 8 provider calls outside transactions");
      pass("Provider delete and get execute outside any DB transaction after claim commit with advisory locks released and maxRetries=0 + AbortSignal passed");
    }

    {
      const seeded: MediaAsset[] = [];
      for (let i = 0; i < 14; i += 1) {
        seeded.push(
          i % 2 === 0
            ? await createAsset({ status: "DELETE_PENDING", expiresAt: null })
            : await createAsset({
                status: "PENDING",
                expiresAt: new Date(Date.now() - 45_000),
              }),
        );
      }
      const store = new Map<string, StoredFile>();
      seedStore(store, seeded);
      const allDeletes: string[] = [];
      const behavior: MockBehavior = {
        onDelete: async (fileId) => {
          await sleep(15);
          allDeletes.push(fileId);
          store.delete(fileId);
          return undefined;
        },
      };
      const m1 = makeMockProvider(store, behavior);
      const m2 = makeMockProvider(store, behavior);
      const m3 = makeMockProvider(store, behavior);

      const [r1, r2, r3] = await Promise.all([
        runMediaLifecycleCleanup(
          { dryRun: false },
          { db: prisma, config: SYNTHETIC_CONFIG, provider: m1.provider },
        ),
        runMediaLifecycleCleanup(
          { dryRun: false },
          { db: db2, config: SYNTHETIC_CONFIG, provider: m2.provider },
        ),
        runMediaLifecycleCleanup(
          { dryRun: false },
          { db: db3, config: SYNTHETIC_CONFIG, provider: m3.provider },
        ),
      ]);

      assert.equal(r1.counts.failed_error + r2.counts.failed_error + r3.counts.failed_error, 0);
      assert.equal(
        allDeletes.length,
        14,
        "each asset must reach provider delete exactly once across concurrent workers",
      );
      assert.equal(new Set(allDeletes).size, 14);
      assert.equal(store.size, 0);

      const rows = await prisma.mediaAsset.findMany({
        where: { id: { in: seeded.map((r) => r.id) } },
      });
      for (const row of rows) {
        assert.equal(row.status, "DELETED");
        assert.equal(
          row.deleteAttempts,
          1,
          `expected exactly 1 persisted delete attempt for ${row.id}`,
        );
      }
      await resetAndVerify("group 9 concurrent multi-worker race");
      pass("Concurrent multi-worker cleanup (3 PrismaClients) serializes claims via advisory locks + CAS so each asset is deleted exactly once with deleteAttempts=1");
    }

    {
      const target = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const targetBefore = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: target.id },
      });
      const store = new Map<string, StoredFile>();
      seedStore(store, [target]);
      const mock = makeMockProvider(store);

      let releaseLock!: () => void;
      let notifyLockHeld!: () => void;
      const lockHeld = new Promise<void>((resolve) => {
        notifyLockHeld = resolve;
      });
      const releaseBarrier = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      let createdServiceId = "";

      const externalTx = db2.$transaction(
        async (tx) => {
          await acquireMediaAssetAdvisoryLock(tx, target.id);
          notifyLockHeld();
          await releaseBarrier;
          const service = await tx.service.create({
            data: {
              title: "Concurrent Late Reference",
              slug: `b2-concurrent-ref-${randomUUID()}`,
              category: "test",
              shortDescription: "short",
              description: "desc",
              imagePublicId: requireFileId(target),
              imageUrl: target.url,
            },
          });
          createdServiceId = service.id;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
      );

      await lockHeld;
      const workerPromise = runMediaLifecycleCleanup(
        { dryRun: false },
        { db: prisma, config: SYNTHETIC_CONFIG, provider: mock.provider },
      );

      await sleep(120);
      assert.equal(
        mock.deletes.length,
        0,
        "worker must not call provider while another transaction holds advisory lock",
      );
      assert.equal(await probeAdvisoryLockFree(db3, target.id), false);
      const during = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: target.id },
      });
      assert.equal(during.status, "DELETE_PENDING");

      releaseLock();
      await externalTx;
      tracked.serviceIds.add(createdServiceId);

      const report = await workerPromise;
      assert.equal(report.counts.skipped_referenced, 1);
      assert.equal(report.providerDeleteCalls, 0);
      assert.equal(mock.deletes.length, 0);
      assert.deepEqual(anomalyCodesFor(report, target.id), [
        "REFERENCED_ASSET_PROTECTED",
      ]);
      assert.equal(findItem(report, target.id).deleteAttempts, 0);

      const after = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: target.id },
      });
      assert.deepEqual(withoutUpdatedAt(after), withoutUpdatedAt(targetBefore));
      assert.ok(after.updatedAt.getTime() > targetBefore.updatedAt.getTime());
      assert.equal(store.has(requireFileId(target)), true);

      await resetAndVerify("group 10 advisory lock and ReadCommitted fresh post-lock read");
      pass("Shared advisory lock serializes with concurrent writers and fresh ReadCommitted post-lock read detects references committed after worker transaction began");
    }

    {
      const target = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(Date.now() - 15 * 60_000),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(Date.now() - 15 * 60_000),
      });
      const store = new Map<string, StoredFile>();
      seedStore(store, [target]);
      let releaseFirstGet!: () => void;
      let notifyFirstGetStarted!: () => void;
      const firstGetStarted = new Promise<void>((resolve) => {
        notifyFirstGetStarted = resolve;
      });
      const firstGetGate = new Promise<void>((resolve) => {
        releaseFirstGet = resolve;
      });
      const observedClaimIds: (string | null)[] = [];
      const m1 = makeMockProvider(store, {
        onGet: async () => {
          const row = await db2.mediaAsset.findUniqueOrThrow({
            where: { id: target.id },
          });
          observedClaimIds.push(row.deletionClaimId);
          notifyFirstGetStarted();
          await firstGetGate;
          throw httpError(404, "gone");
        },
      });
      const m2 = makeMockProvider(store);

      const worker1Promise = runMediaLifecycleCleanup(
        { dryRun: false },
        { db: prisma, config: SYNTHETIC_CONFIG, provider: m1.provider },
      );
      await firstGetStarted;

      const worker2 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { db: db2, config: SYNTHETIC_CONFIG, provider: m2.provider },
      );
      assert.equal(worker2.providerDeleteCalls, 0);
      assert.equal(worker2.providerGetCalls, 0);
      assert.equal(m2.deletes.length, 0);
      assert.equal(m2.gets.length, 0);
      assert.equal(worker2.selected, 0);
      assert.equal(worker2.scanned.staleDeleting, 0);

      releaseFirstGet();
      const worker1 = await worker1Promise;
      assert.equal(worker1.counts.reconciled_deleted, 1);
      assert.equal(worker1.providerDeleteCalls, 0);
      assert.equal(worker1.providerGetCalls, 1);
      assert.ok(
        observedClaimIds[0] !== null &&
          observedClaimIds[0] !== target.deletionClaimId,
      );
      const finalRow = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: target.id },
      });
      assert.equal(finalRow.status, "DELETED");
      assert.equal(finalRow.deleteAttempts, 1);

      await resetAndVerify("group 11a stale claim fencing between concurrent workers");

      const raceTarget = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(Date.now() - 15 * 60_000),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(Date.now() - 15 * 60_000),
      });
      const raceStore = new Map<string, StoredFile>();
      seedStore(raceStore, [raceTarget]);
      let raceServiceId = "";
      const raceMock = makeMockProvider(raceStore, {
        onGet: async (fileId) => {
          const created = await db3.service.create({
            data: {
              title: "Reference added during stale get",
              slug: `b2-during-get-${randomUUID()}`,
              category: "test",
              shortDescription: "short",
              description: "desc",
              imagePublicId: fileId,
              imageUrl: raceTarget.url,
            },
          });
          raceServiceId = created.id;
          const entry = raceStore.get(fileId);
          assert.ok(entry);
          return { ...entry };
        },
      });

      const report = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: raceMock.provider },
      );
      tracked.serviceIds.add(raceServiceId);
      assert.equal(report.counts.skipped_referenced, 1);
      assert.equal(report.providerDeleteCalls, 0);
      assert.equal(report.providerGetCalls, 1);
      assert.equal(raceMock.deletes.length, 0);
      assert.equal(findItem(report, raceTarget.id).outcome, "skipped_referenced");
      assert.deepEqual(anomalyCodesFor(report, raceTarget.id), [
        "REFERENCED_ASSET_PROTECTED",
      ]);
      const raceRow = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: raceTarget.id },
      });
      assert.equal(raceRow.status, "DELETE_PENDING");
      assert.equal(raceRow.deletionClaimId, null);
      assert.equal(raceRow.deletionClaimedAt, null);
      assert.equal(raceRow.deleteAttempts, 1);
      assert.equal(raceStore.size, 1);

      await resetAndVerify("group 11b reference appearing during stale get");
      pass("Stale claims rotate claim IDs and fence concurrent workers, and references appearing during stale provider get abort the delete before any attempt is burned");
    }

    {
      const dp404 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const store404 = new Map<string, StoredFile>();
      seedStore(store404, [dp404]);
      const mock404 = makeMockProvider(store404, {
        onDelete: (fileId, _opts, store) => {
          store.delete(fileId);
          throw httpError(404, "File does not exist");
        },
      });
      const r404 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock404.provider },
      );
      assert.equal(r404.counts.already_absent, 1);
      assert.equal(r404.providerDeleteCalls, 1);
      assert.equal(r404.providerGetCalls, 1);
      const row404 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: dp404.id } });
      assert.equal(row404.status, "DELETED");
      assert.ok(row404.deletedAt instanceof Date);
      assert.equal(row404.deleteAttempts, 1);
      assert.equal(store404.size, 0);
      await clearAssetsOnly();

      const preGet404 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const rPreGet404 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: makeMockProvider(new Map()).provider },
      );
      assert.equal(rPreGet404.counts.already_absent, 1);
      assert.equal(rPreGet404.providerDeleteCalls, 0);
      assert.equal(rPreGet404.providerGetCalls, 1);
      assert.equal(findItem(rPreGet404, preGet404.id).providerDeleteCalls, 0);
      const rowPreGet404 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: preGet404.id } });
      assert.equal(rowPreGet404.status, "DELETED");
      assert.equal(rowPreGet404.deleteAttempts, 0);
      await clearAssetsOnly();

      const dp = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const originalExpiry = new Date(Date.now() - 120_000);
      const expiredP = await createAsset({
        status: "PENDING",
        expiresAt: originalExpiry,
      });
      const store = new Map<string, StoredFile>();
      seedStore(store, [dp, expiredP]);
      let rejectStatus = 403;
      const mock = makeMockProvider(store, {
        onDelete: () => {
          throw httpError(rejectStatus, "Rejected by mock provider");
        },
      });

      for (const expectedAttempt of [1, 2, 3]) {
        const report = await runMediaLifecycleCleanup(
          { dryRun: false },
          { ...baseDeps, provider: mock.provider },
        );
        assert.equal(report.providerDeleteCalls, 2);
        assert.equal(report.providerGetCalls, 2);
        assert.equal(
          report.counts.retry_scheduled,
          expectedAttempt < 3 ? 2 : 0,
        );
        assert.equal(report.counts.retry_exhausted, expectedAttempt === 3 ? 2 : 0);

        for (const id of [dp.id, expiredP.id]) {
          const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id } });
          assert.equal(row.deleteAttempts, expectedAttempt);
          assert.equal(row.deletionClaimId, null);
          assert.equal(row.deletionClaimedAt, null);
          assert.ok(row.lastDeleteAttemptAt instanceof Date);
          assert.ok(["DELETE_PENDING", "PENDING"].includes(row.status));
          assert.ok(!anomalyCodesFor(report, id).includes("PROVIDER_IDENTITY_MISMATCH"));
        }
        const expRow = await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: expiredP.id },
        });
        assert.equal(expRow.status, "PENDING");
        assert.equal(expRow.expiresAt?.getTime(), originalExpiry.getTime());
      }

      const beforeR4 = await prisma.mediaAsset.findMany({ orderBy: { id: "asc" } });
      const deletesBeforeR4 = mock.deletes.length;
      rejectStatus = 429;
      const r4 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(r4.counts.retry_exhausted, 2);
      assert.equal(r4.providerDeleteCalls, 0);
      assert.equal(r4.providerGetCalls, 0);
      assert.equal(mock.deletes.length, deletesBeforeR4);
      const afterR4 = await prisma.mediaAsset.findMany({ orderBy: { id: "asc" } });
      assert.equal(afterR4.length, beforeR4.length);
      for (const before of beforeR4) {
        const after = afterR4.find((r) => r.id === before.id);
        assert.ok(after);
        assert.deepEqual(withoutUpdatedAt(after), withoutUpdatedAt(before));
        assert.ok(after.updatedAt.getTime() > before.updatedAt.getTime());
      }
      assert.equal(store.size, 2);
      assert.deepEqual(anomalyCodesFor(r4, dp.id), ["DELETE_RETRY_EXHAUSTED"]);
      await clearAssetsOnly();

      const rateLimited = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const store429 = new Map<string, StoredFile>();
      seedStore(store429, [rateLimited]);
      const mock429 = makeMockProvider(store429, {
        onDelete: () => {
          throw httpError(429, "Too Many Requests");
        },
      });
      const r429 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock429.provider },
      );
      assert.equal(r429.counts.retry_scheduled, 1);
      assert.equal(r429.providerGetCalls, 1);
      assert.equal(r429.providerDeleteCalls, 1);

      await resetAndVerify("group 12 persistent max-3 retry exhaustion and 404 handling");
      pass("Persistent max-3 attempts enforced across 403/429 rejections, PENDING expiry restored on release, exhausted run makes zero provider calls and rotates only updatedAt, delete 404 finalizes after successful pre-get, pre-get 404 finalizes DELETED without delete");
    }

    {
      const a1 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const s1 = new Map<string, StoredFile>();
      seedStore(s1, [a1]);
      let deletes1 = 0;
      const m1 = makeMockProvider(s1, {
        onDelete: () => {
          deletes1 += 1;
          return new Promise(() => {});
        },
        onGet: (fileId) => {
          if (deletes1 === 0) return defaultGet(fileId, s1);
          throw httpError(404, "Not Found");
        },
      });
      const t0 = Date.now();
      const r1 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m1.provider },
      );
      assert.ok(Date.now() - t0 < 2500, "hanging delete must be bounded by providerTimeoutMs");
      assert.equal(r1.counts.reconciled_deleted, 1);
      assert.equal(r1.providerDeleteCalls, 1);
      assert.equal(r1.providerGetCalls, 2);
      const row1 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a1.id } });
      assert.equal(row1.status, "DELETED");
      assert.equal(row1.deleteAttempts, 1);
      await clearAssetsOnly();

      const origExpiry = new Date(Date.now() - 60_000);
      const a2 = await createAsset({ status: "PENDING", expiresAt: origExpiry });
      const s2 = new Map<string, StoredFile>();
      seedStore(s2, [a2]);
      const m2 = makeMockProvider(s2, {
        onDelete: (_fileId, options) =>
          new Promise((_, reject) => {
            options.signal.addEventListener(
              "abort",
              () =>
                reject(
                  Object.assign(new Error("Request aborted"), { name: "AbortError" }),
                ),
              { once: true },
            );
          }),
      });
      const r2 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m2.provider },
      );
      assert.equal(r2.counts.retry_scheduled, 1);
      assert.equal(r2.providerDeleteCalls, 1);
      assert.equal(r2.providerGetCalls, 2);
      const row2 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a2.id } });
      assert.equal(row2.status, "PENDING");
      assert.equal(row2.deleteAttempts, 1);
      assert.equal(row2.expiresAt?.getTime(), origExpiry.getTime());
      assert.equal(row2.deletionClaimId, null);
      assert.ok(s2.has(requireFileId(a2)));
      await clearAssetsOnly();

      const a3 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const s3 = new Map<string, StoredFile>();
      seedStore(s3, [a3]);
      let deletes3 = 0;
      const m3 = makeMockProvider(s3, {
        onDelete: () => {
          deletes3 += 1;
          throw Object.assign(new Error("Connection timed out"), {
            name: "APIConnectionTimeoutError",
          });
        },
        onGet: (fileId) => {
          if (deletes3 === 0) return defaultGet(fileId, s3);
          throw httpError(404, "Not Found");
        },
      });
      const r3 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m3.provider },
      );
      assert.equal(r3.counts.reconciled_deleted, 1);
      assert.equal(r3.providerDeleteCalls, 1);
      assert.equal(r3.providerGetCalls, 2);
      const row3 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a3.id } });
      assert.equal(row3.status, "DELETED");
      await clearAssetsOnly();

      const a4 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const s4 = new Map<string, StoredFile>();
      seedStore(s4, [a4]);
      let getMode4: "503" | "timeout" | "404" = "503";
      let deletes4 = 0;
      const m4 = makeMockProvider(s4, {
        onDelete: () => {
          deletes4 += 1;
          throw httpError(500, "Internal Server Error");
        },
        onGet: (fileId) => {
          if (deletes4 === 0) return defaultGet(fileId, s4);
          if (getMode4 === "503") throw httpError(503, "Service Unavailable");
          if (getMode4 === "404") throw httpError(404, "Not Found");
          return new Promise(() => {});
        },
      });
      const r4a = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m4.provider },
      );
      assert.equal(r4a.counts.uncertain_pending, 1);
      assert.equal(r4a.providerDeleteCalls, 1);
      assert.equal(r4a.providerGetCalls, 2);
      const row4a = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a4.id } });
      assert.equal(row4a.status, "DELETING");
      assert.ok(row4a.deletionClaimId !== null);
      assert.equal(row4a.deletedAt, null);
      assert.equal(row4a.deleteAttempts, 1);

      const r4b = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m4.provider },
      );
      assert.equal(r4b.selected, 0);
      assert.equal(r4b.scanned.activeDeletingSkipped, 1);
      assert.equal(r4b.providerDeleteCalls, 0);
      assert.equal(r4b.providerGetCalls, 0);

      await prisma.mediaAsset.update({
        where: { id: a4.id },
        data: { deletionClaimedAt: new Date(Date.now() - 10 * 60_000) },
      });
      getMode4 = "404";
      const r4c = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m4.provider },
      );
      assert.equal(r4c.counts.reconciled_deleted, 1);
      assert.equal(r4c.providerDeleteCalls, 0);
      assert.equal(r4c.providerGetCalls, 1);
      const row4c = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a4.id } });
      assert.equal(row4c.status, "DELETED");
      assert.equal(row4c.deleteAttempts, 1);
      await clearAssetsOnly();

      const a5 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const s5 = new Map<string, StoredFile>();
      seedStore(s5, [a5]);
      let deletes5 = 0;
      const m5 = makeMockProvider(s5, {
        onDelete: () => {
          deletes5 += 1;
          throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
        },
        onGet: (fileId) => {
          if (deletes5 === 0) return defaultGet(fileId, s5);
          return {
            fileId: a5.fileId,
            filePath: `/clients/kavis-construction/services/${makeAssetFixture().fileName}`,
            name: "unexpected-name.png",
          };
        },
      });
      const r5 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m5.provider },
      );
      assert.deepEqual(anomalyCodesFor(r5, a5.id), ["PROVIDER_IDENTITY_MISMATCH"]);
      assert.equal(r5.counts.retry_scheduled, 1);
      assert.equal(r5.providerDeleteCalls, 1);
      assert.equal(r5.providerGetCalls, 2);
      const row5 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a5.id } });
      assert.equal(row5.status, "DELETE_PENDING");
      assert.equal(row5.deletedAt, null);
      assert.equal(row5.deleteAttempts, 1);
      await clearAssetsOnly();

      const a6 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const s6 = new Map<string, StoredFile>();
      seedStore(s6, [a6]);
      let deletes6 = 0;
      const m6 = makeMockProvider(s6, {
        onDelete: () => {
          deletes6 += 1;
          return new Promise(() => {});
        },
        onGet: (fileId) =>
          deletes6 === 0 ? defaultGet(fileId, s6) : new Promise(() => {}),
      });
      const t6 = Date.now();
      const r6 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 100 },
        { ...baseDeps, provider: m6.provider },
      );
      assert.ok(Date.now() - t6 < 2000, "double timeout must be bounded by providerTimeoutMs");
      assert.equal(r6.counts.uncertain_pending, 1);
      assert.equal(r6.providerDeleteCalls, 1);
      assert.equal(r6.providerGetCalls, 2);
      const row6 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a6.id } });
      assert.equal(row6.status, "DELETING");
      assert.equal(row6.deletedAt, null);
      assert.equal(row6.deleteAttempts, 1);
      assert.ok(row6.deletionClaimId !== null);

      await resetAndVerify("group 13 timeouts and uncertain reconciliation");
      pass("Timeouts (hang, signal abort, SDK timeout error), 5xx and network failures reconciled via get: 404→reconciled_deleted, present→retry_scheduled, unconfirmed get→uncertain_pending with lease protection, mismatch→PROVIDER_IDENTITY_MISMATCH");
    }

    {
      const old = new Date(Date.now() - 10 * 60_000);

      const fresh = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(),
      });
      const freshBefore = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: fresh.id } });
      const mFresh = makeMockProvider(new Map());
      const rFresh = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mFresh.provider },
      );
      assert.equal(rFresh.selected, 0);
      assert.equal(rFresh.scanned.activeDeletingSkipped, 1);
      assert.equal(rFresh.providerDeleteCalls, 0);
      assert.equal(rFresh.providerGetCalls, 0);
      assert.equal(rFresh.anomalies.length, 0);
      assert.deepEqual(
        await prisma.mediaAsset.findUniqueOrThrow({ where: { id: fresh.id } }),
        freshBefore,
      );
      await clearAssetsOnly();

      const nullClaim = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
        deleteAttempts: 1,
      });
      const sNull = new Map<string, StoredFile>();
      const mNull = makeMockProvider(sNull);
      const rNull = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mNull.provider },
      );
      assert.equal(rNull.counts.reconciled_deleted, 1);
      assert.equal(rNull.providerGetCalls, 1);
      assert.equal(rNull.providerDeleteCalls, 0);
      const rowNull = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: nullClaim.id } });
      assert.equal(rowNull.status, "DELETED");
      assert.equal(rowNull.deleteAttempts, 1);
      await clearAssetsOnly();

      const stalePresent = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: old,
        deleteAttempts: 1,
        lastDeleteAttemptAt: old,
      });
      const sPresent = new Map<string, StoredFile>();
      seedStore(sPresent, [stalePresent]);
      const mPresent = makeMockProvider(sPresent);
      const rPresent = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mPresent.provider },
      );
      assert.equal(rPresent.counts.deleted, 1);
      assert.equal(rPresent.providerGetCalls, 1);
      assert.equal(rPresent.providerDeleteCalls, 1);
      const rowPresent = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: stalePresent.id },
      });
      assert.equal(rowPresent.status, "DELETED");
      assert.equal(rowPresent.deleteAttempts, 2);
      assert.equal(sPresent.size, 0);
      await clearAssetsOnly();

      const lastAt = new Date(old.getTime() - 1000);
      const staleExhausted = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: old,
        deleteAttempts: 3,
        lastDeleteAttemptAt: lastAt,
      });
      const sEx = new Map<string, StoredFile>();
      seedStore(sEx, [staleExhausted]);
      const mEx = makeMockProvider(sEx);
      const rEx = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mEx.provider },
      );
      assert.equal(rEx.counts.retry_exhausted, 1);
      assert.equal(rEx.providerGetCalls, 1);
      assert.equal(rEx.providerDeleteCalls, 0);
      assert.deepEqual(anomalyCodesFor(rEx, staleExhausted.id), ["DELETE_RETRY_EXHAUSTED"]);
      const rowEx = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: staleExhausted.id },
      });
      assert.equal(rowEx.status, "DELETE_PENDING");
      assert.equal(rowEx.deleteAttempts, 3);
      assert.equal(rowEx.deletionClaimId, null);
      assert.equal(rowEx.deletionClaimedAt, null);
      assert.equal(rowEx.expiresAt, null);
      assert.equal(rowEx.lastDeleteAttemptAt?.getTime(), lastAt.getTime());
      assert.equal(sEx.size, 1);
      await clearAssetsOnly();

      const staleGetFail = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: old,
        deleteAttempts: 2,
        lastDeleteAttemptAt: lastAt,
      });
      const mGetFail = makeMockProvider(new Map(), {
        onGet: () => {
          throw httpError(503, "Provider unavailable");
        },
      });
      const rGetFail = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mGetFail.provider },
      );
      assert.equal(rGetFail.counts.stale_reconcile_deferred, 1);
      assert.equal(rGetFail.providerGetCalls, 1);
      assert.equal(rGetFail.providerDeleteCalls, 0);
      const rowGetFail = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: staleGetFail.id },
      });
      assert.equal(rowGetFail.status, "DELETE_PENDING");
      assert.equal(rowGetFail.deleteAttempts, 2);
      assert.equal(rowGetFail.deletionClaimId, null);
      assert.equal(rowGetFail.lastDeleteAttemptAt?.getTime(), lastAt.getTime());
      assert.equal(
        anomalyCodesFor(rGetFail, staleGetFail.id).includes("DELETE_RETRY_EXHAUSTED"),
        false,
      );
      await clearAssetsOnly();

      const badPath = `/outside/${makeAssetFixture().fileName}`;
      const staleInvalid = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: old,
        deleteAttempts: 1,
        filePath: badPath,
        url: `https://ik.imagekit.io/saifdev${badPath}`,
      });
      const beforeInvalid = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: staleInvalid.id },
      });
      const mInvalid = makeMockProvider(new Map());
      const rInvalid = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mInvalid.provider },
      );
      assert.equal(rInvalid.counts.skipped_invalid_identity, 1);
      assert.equal(rInvalid.providerDeleteCalls, 0);
      assert.equal(rInvalid.providerGetCalls, 0);
      assert.deepEqual(anomalyCodesFor(rInvalid, staleInvalid.id), [
        "INVALID_REGISTERED_IDENTITY",
      ]);
      const afterInvalid = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: staleInvalid.id },
      });
      assert.deepEqual(withoutUpdatedAt(afterInvalid), withoutUpdatedAt(beforeInvalid));
      assert.ok(afterInvalid.updatedAt.getTime() > beforeInvalid.updatedAt.getTime());

      await resetAndVerify("group 14 stale DELETING recovery matrix");
      pass("Stale DELETING recovery matrix: fresh claims untouched, null-claim stale reconciled, get-present retries up to max 3, max-3 exhaustion never deletes, get-failure defers without burning attempts, invalid identity rotates only updatedAt");
    }

    {
      const childPath = path.join(tmpdir(), `b2-crash-child-${randomUUID()}.mts`);
      tempPaths.push(childPath);
      const childSource = [
        'import { readFileSync, writeFileSync } from "node:fs";',
        'import { createRequire } from "node:module";',
        'import { pathToFileURL } from "node:url";',
        `const repoRoot = ${JSON.stringify(repoRoot)};`,
        `const config = ${JSON.stringify(SYNTHETIC_CONFIG)};`,
        "const assetId = process.argv[2];",
        "const mode = process.argv[3];",
        "const statePath = process.argv[4];",
        'const state = JSON.parse(readFileSync(statePath, "utf8"));',
        'const require = createRequire(repoRoot + "/package.json");',
        'const { PrismaPg } = require("@prisma/adapter-pg");',
        'const { PrismaClient } = await import(pathToFileURL(repoRoot + "/src/generated/prisma/client.ts").href);',
        'const { runMediaLifecycleCleanup } = await import(pathToFileURL(repoRoot + "/src/lib/media/media-cleanup.impl.ts").href);',
        'const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });',
        "try {",
        "  const provider = {",
        "    async get(fileId) {",
        "      const entry = state.store[fileId];",
        "      if (!entry) { const err = new Error('Not found'); err.name = 'NotFoundError'; err.status = 404; throw err; }",
        "      return { ...entry };",
        "    },",
        "    async delete(fileId) {",
        "      state.marker = 'entered-delete:' + mode;",
        "      if (mode !== 'before_delete') { delete state.store[fileId]; }",
        "      writeFileSync(statePath, JSON.stringify(state));",
        "      process.exit(1);",
        "    },",
        "  };",
        "  await runMediaLifecycleCleanup({ dryRun: false }, { db: prisma, provider, config });",
        "  throw new Error('Expected child crash inside provider delete');",
        "} finally {",
        "  await prisma.$disconnect().catch(() => {});",
        "}",
      ].join("\n");
      writeFileSync(childPath, childSource, "utf8");

      const runCrashScenario = async (params: {
        mode: "before_delete" | "after_delete" | "third_attempt_after_delete";
        seedAttempts: number;
      }) => {
        const seeded = await createAsset({
          status: "DELETE_PENDING",
          expiresAt: null,
          deleteAttempts: params.seedAttempts,
          lastDeleteAttemptAt:
            params.seedAttempts > 0 ? new Date(Date.now() - 30_000) : null,
        });
        const initialStore = new Map<string, StoredFile>();
        seedStore(initialStore, [seeded]);
        const statePath = path.join(
          tmpdir(),
          `b2-crash-state-${randomUUID()}.json`,
        );
        tempPaths.push(statePath);
        writeFileSync(
          statePath,
          JSON.stringify({
            store: Object.fromEntries(initialStore.entries()),
            marker: null,
          }),
          "utf8",
        );

        const envDb = process.env.DATABASE_URL as string;
        assert.ok(envDb.includes("kavis_media_test"));
        const res = spawnSync(
          process.execPath,
          [
            tsxCli,
            "--conditions=react-server",
            childPath,
            seeded.id,
            params.mode,
            statePath,
          ],
          {
            cwd: process.cwd(),
            env: {
              ...process.env,
              NODE_ENV: "test",
              DATABASE_URL: envDb,
              TSX_TSCONFIG_PATH: path.join(process.cwd(), "tsconfig.json"),
            },
            encoding: "utf8",
            timeout: 45_000,
            maxBuffer: 16 * 1024 * 1024,
          },
        );

        const persisted = JSON.parse(readFileSync(statePath, "utf8")) as {
          store: Record<string, StoredFile>;
          marker: string | null;
        };
        assert.equal(
          res.status,
          1,
          `child expected exit code 1, got ${res.status} signal=${res.signal} stderr=${res.stderr}`,
        );
        assert.equal(res.signal, null);
        assert.equal(persisted.marker, `entered-delete:${params.mode}`);
        assert.ok(
          !res.stderr.includes("Expected child crash"),
          `unexpected child stderr: ${res.stderr}`,
        );
        assert.ok(
          !res.stderr.includes("ERR_MODULE_NOT_FOUND"),
          `child module resolution failed: ${res.stderr}`,
        );

        const crashedRow = await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: seeded.id },
        });
        assert.equal(crashedRow.status, "DELETING");
        assert.equal(crashedRow.deletedAt, null);
        assert.ok(crashedRow.deletionClaimId !== null);
        assert.equal(crashedRow.deleteAttempts, params.seedAttempts + 1);

        const crashedStore = new Map<string, StoredFile>(
          Object.entries(persisted.store),
        );
        const storeSizeBeforeRecovery = crashedStore.size;

        await prisma.mediaAsset.update({
          where: { id: seeded.id },
          data: { deletionClaimedAt: new Date(Date.now() - 10 * 60_000) },
        });

        const recoveryMock = makeMockProvider(crashedStore);
        const recovery = await runMediaLifecycleCleanup(
          { dryRun: false },
          { ...baseDeps, provider: recoveryMock.provider },
        );
        const finalRow = await prisma.mediaAsset.findUniqueOrThrow({
          where: { id: seeded.id },
        });

        return {
          crashedRow,
          recovery,
          recoveryMock,
          crashedStore,
          storeSizeBeforeRecovery,
          finalRow,
        };
      };

      const beforeCrash = await runCrashScenario({
        mode: "before_delete",
        seedAttempts: 0,
      });
      assert.equal(beforeCrash.crashedRow.deleteAttempts, 1);
      assert.equal(beforeCrash.storeSizeBeforeRecovery, 1);
      assert.equal(beforeCrash.recovery.counts.deleted, 1);
      assert.equal(beforeCrash.recovery.providerGetCalls, 1);
      assert.equal(beforeCrash.recovery.providerDeleteCalls, 1);
      assert.equal(beforeCrash.recoveryMock.deletes.length, 1);
      assert.equal(beforeCrash.crashedStore.size, 0);
      assert.equal(beforeCrash.finalRow.status, "DELETED");
      assert.equal(beforeCrash.finalRow.deleteAttempts, 2);
      await clearAssetsOnly();

      const afterCrash = await runCrashScenario({
        mode: "after_delete",
        seedAttempts: 0,
      });
      assert.equal(afterCrash.crashedRow.deleteAttempts, 1);
      assert.equal(afterCrash.storeSizeBeforeRecovery, 0);
      assert.equal(afterCrash.recovery.counts.reconciled_deleted, 1);
      assert.equal(afterCrash.recovery.providerGetCalls, 1);
      assert.equal(afterCrash.recovery.providerDeleteCalls, 0);
      assert.equal(afterCrash.recoveryMock.deletes.length, 0);
      assert.equal(afterCrash.finalRow.status, "DELETED");
      assert.equal(afterCrash.finalRow.deleteAttempts, 1);
      await clearAssetsOnly();

      const thirdCrash = await runCrashScenario({
        mode: "third_attempt_after_delete",
        seedAttempts: 2,
      });
      assert.equal(thirdCrash.crashedRow.deleteAttempts, 3);
      assert.equal(thirdCrash.storeSizeBeforeRecovery, 0);
      assert.equal(thirdCrash.recovery.counts.reconciled_deleted, 1);
      assert.equal(thirdCrash.recovery.providerGetCalls, 1);
      assert.equal(thirdCrash.recovery.providerDeleteCalls, 0);
      assert.equal(thirdCrash.recoveryMock.deletes.length, 0);
      assert.equal(thirdCrash.finalRow.status, "DELETED");
      assert.equal(thirdCrash.finalRow.deleteAttempts, 3);

      await resetAndVerify("group 15 real subprocess crashes");
      pass("Real child-process crashes (process.exit(1) inside provider delete) reconcile via stale recovery: crash-before-delete retries once and succeeds (attempt 2), crash-after-delete finalizes via get 404 with 0 extra deletes and unchanged attempts (including 3rd attempt at max)");
    }

    {
      const a1 = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const a2 = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 60_000),
      });
      const fpBeforeCli = await captureFingerprint();
      const cliPath = path.join(process.cwd(), "scripts", "cleanup-media.ts");
      const cliEnv: Record<string, string> = {
        NODE_ENV: "test",
        DATABASE_URL: process.env.DATABASE_URL as string,
        IMAGEKIT_PUBLIC_KEY: SYNTHETIC_CONFIG.publicKey,
        IMAGEKIT_PRIVATE_KEY: "synthetic-private-key-never-used",
        IMAGEKIT_URL_ENDPOINT: SYNTHETIC_CONFIG.urlEndpoint,
        IMAGEKIT_ROOT_FOLDER: SYNTHETIC_CONFIG.rootFolder,
      };

      const defaultRun = runTsxScript(cliPath, [], cliEnv);
      assert.equal(
        defaultRun.status,
        0,
        `CLI default dry-run failed: stderr=${defaultRun.stderr} stdout=${defaultRun.stdout}`,
      );
      const parsedDefault = JSON.parse(defaultRun.stdout) as {
        mode: string;
        target: string;
        database: string;
        report: MediaCleanupReport;
      };
      assert.equal(parsedDefault.database, "kavis_media_test");
      assert.equal(parsedDefault.mode, "dry-run");
      assert.equal(parsedDefault.report.dryRun, true);
      assert.equal(parsedDefault.target.includes("kavis_media_test"), true);
      assert.equal(parsedDefault.report.selected, 2);
      assert.equal(parsedDefault.report.counts.planned, 2);
      assert.equal(parsedDefault.report.providerDeleteCalls, 0);
      assert.equal(parsedDefault.report.providerGetCalls, 0);
      assert.deepEqual(
        parsedDefault.report.items.map((i) => i.assetId).sort(),
        [a1.id, a2.id].sort(),
      );

      const limitRun = runTsxScript(cliPath, ["--dry-run", "--limit", "5"], cliEnv);
      assert.equal(limitRun.status, 0, `CLI --limit 5 failed: ${limitRun.stderr}`);
      const parsedLimit = JSON.parse(limitRun.stdout) as {
        report: MediaCleanupReport;
      };
      assert.equal(parsedLimit.report.batchSize, 5);
      assert.equal(parsedLimit.report.dryRun, true);

      const badLimit = runTsxScript(cliPath, ["--limit=21"], cliEnv);
      assert.equal(badLimit.status, 1);
      assert.ok(badLimit.stderr.includes("--limit"));

      const badFlag = runTsxScript(cliPath, ["--unknown-flag"], cliEnv);
      assert.equal(badFlag.status, 1);

      const remoteUrl = new URL(process.env.DATABASE_URL as string);
      remoteUrl.hostname = "non-local-db.invalid";
      const remoteRefused = runTsxScript(cliPath, ["--limit=1"], {
        ...cliEnv,
        DATABASE_URL: remoteUrl.toString(),
      });
      assert.equal(remoteRefused.status, 1);
      assert.ok(
        remoteRefused.stderr.includes(
          "Refusing to run media cleanup against non-local database host",
        ),
        `expected non-local guard message, got ${remoteRefused.stderr}`,
      );

      assert.deepEqual(await captureFingerprint(), fpBeforeCli);
      await resetAndVerify("group 16 CLI smoke");
      pass("Operator CLI defaults to dry-run with JSON report and zero DB/provider side effects, validates --limit 1..20 and flags, and refuses non-local database hosts before connecting");
    }

    {
      const {
        parseMediaCleanupCliArgs,
        assertMediaCleanupLoopbackUrl,
        verifyConnectedDatabaseIdentity,
        assertMediaCleanupExecuteConfirmation,
      } = await import("../src/lib/media/media-cleanup-cli-policy");

      assert.deepEqual(parseMediaCleanupCliArgs([]), {
        dryRun: true,
        batchSize: 20,
        confirmDatabase: null,
      });
      assert.deepEqual(
        parseMediaCleanupCliArgs(["--execute", "--limit=7", "--confirm-database", "customdb"]),
        { dryRun: false, batchSize: 7, confirmDatabase: "customdb" },
      );
      assert.deepEqual(
        parseMediaCleanupCliArgs(["--execute", "--confirm-database=customdb"]),
        { dryRun: false, batchSize: 20, confirmDatabase: "customdb" },
      );
      for (const argv of [
        ["--limit=0"],
        ["--limit=21"],
        ["--limit=abc"],
        ["--limit", "0"],
        ["--confirm-database="],
        ["--confirm-database", "--execute"],
        ["--confirm-database"],
        ["--confirm-database= padded "],
      ]) {
        assert.throws(() => parseMediaCleanupCliArgs(argv));
      }

      assert.equal(
        assertMediaCleanupLoopbackUrl("postgresql://u:p@localhost:5432/kavis_media_test").expectedDatabase,
        "kavis_media_test",
      );
      assert.equal(
        assertMediaCleanupLoopbackUrl("postgresql://u:p@127.0.0.1:5432/otherdb").expectedDatabase,
        "otherdb",
      );
      assert.equal(
        assertMediaCleanupLoopbackUrl("postgresql://u:p@[::1]:5432/otherdb").expectedDatabase,
        "otherdb",
      );
      assert.throws(
        () => assertMediaCleanupLoopbackUrl("postgresql://u:p@db.example.neon.tech:5432/otherdb"),
        /non-local database host/,
      );
      assert.throws(() => assertMediaCleanupLoopbackUrl("http://localhost:5432/otherdb"));
      assert.throws(() => assertMediaCleanupLoopbackUrl("postgresql://u:p@localhost:5432/"));
      assert.throws(() => assertMediaCleanupLoopbackUrl("postgresql://u:p@localhost:5432/a/b"));

      assert.equal(
        verifyConnectedDatabaseIdentity(
          [{ databaseName: "mydb", serverAddress: "127.0.0.1", serverPort: 5432 }],
          "mydb",
        ).databaseName,
        "mydb",
      );
      assert.equal(
        verifyConnectedDatabaseIdentity(
          [{ databaseName: "mydb", serverAddress: "::1", serverPort: 5432 }],
          "mydb",
        ).databaseName,
        "mydb",
      );
      assert.throws(() =>
        verifyConnectedDatabaseIdentity(
          [{ databaseName: "mydb", serverAddress: "10.20.30.40", serverPort: 5432 }],
          "mydb",
        ),
      );
      assert.throws(() =>
        verifyConnectedDatabaseIdentity(
          [{ databaseName: "other", serverAddress: "127.0.0.1", serverPort: 5432 }],
          "mydb",
        ),
      );
      assert.throws(() =>
        verifyConnectedDatabaseIdentity(
          [{ databaseName: "mydb", serverAddress: null, serverPort: 5432 }],
          "mydb",
        ),
      );
      assert.throws(() =>
        verifyConnectedDatabaseIdentity(
          [
            { databaseName: "mydb", serverAddress: "127.0.0.1", serverPort: 5432 },
            { databaseName: "mydb", serverAddress: "127.0.0.1", serverPort: 5432 },
          ],
          "mydb",
        ),
      );

      assert.doesNotThrow(() =>
        assertMediaCleanupExecuteConfirmation({ dryRun: true, databaseName: "anydb", confirmDatabase: null }),
      );
      assert.doesNotThrow(() =>
        assertMediaCleanupExecuteConfirmation({
          dryRun: false,
          databaseName: "kavis_media_test",
          confirmDatabase: null,
        }),
      );
      assert.doesNotThrow(() =>
        assertMediaCleanupExecuteConfirmation({
          dryRun: false,
          databaseName: "custom_non_test_db",
          confirmDatabase: "custom_non_test_db",
        }),
      );
      assert.throws(
        () =>
          assertMediaCleanupExecuteConfirmation({
            dryRun: false,
            databaseName: "custom_non_test_db",
            confirmDatabase: null,
          }),
        /--confirm-database=custom_non_test_db/,
      );
      assert.throws(() =>
        assertMediaCleanupExecuteConfirmation({
          dryRun: false,
          databaseName: "custom_non_test_db",
          confirmDatabase: "wrong",
        }),
      );
      assert.throws(() =>
        assertMediaCleanupExecuteConfirmation({
          dryRun: false,
          databaseName: "kavis_media_test",
          confirmDatabase: "other_db",
        }),
      );

      await resetAndVerify("pre group 17 CLI execute checks");
      const cliPath = path.join(process.cwd(), "scripts", "cleanup-media.ts");
      const testDbUrl = process.env.DATABASE_URL as string;
      const cliEnv17: Record<string, string> = {
        NODE_ENV: "test",
        DATABASE_URL: testDbUrl,
        IMAGEKIT_PUBLIC_KEY: SYNTHETIC_CONFIG.publicKey,
        IMAGEKIT_PRIVATE_KEY: "synthetic-private-key-never-used",
        IMAGEKIT_URL_ENDPOINT: SYNTHETIC_CONFIG.urlEndpoint,
        IMAGEKIT_ROOT_FOLDER: SYNTHETIC_CONFIG.rootFolder,
      };

      const execTest = runTsxScript(cliPath, ["--execute"], cliEnv17);
      assert.equal(execTest.status, 0, `CLI execute on kavis_media_test failed: ${execTest.stderr}`);
      const parsedExecTest = JSON.parse(execTest.stdout) as {
        database: string;
        mode: string;
        report: MediaCleanupReport;
      };
      assert.equal(parsedExecTest.database, "kavis_media_test");
      assert.equal(parsedExecTest.mode, "execute");
      assert.equal(parsedExecTest.report.dryRun, false);
      assert.equal(parsedExecTest.report.selected, 0);
      assert.equal(parsedExecTest.report.providerDeleteCalls, 0);

      const execTestWrongConfirm = runTsxScript(
        cliPath,
        ["--execute", "--confirm-database=kavis_recovery"],
        cliEnv17,
      );
      assert.equal(execTestWrongConfirm.status, 1);
      assert.equal(execTestWrongConfirm.stdout, "");
      assert.ok(execTestWrongConfirm.stderr.includes("kavis_media_test"));

      const execMissingConfirmValue = runTsxScript(
        cliPath,
        ["--execute", "--confirm-database", "--limit=5"],
        cliEnv17,
      );
      assert.equal(execMissingConfirmValue.status, 1);
      assert.ok(execMissingConfirmValue.stderr.includes("--confirm-database"));

      const recoveryUrl = testDbUrl.replace(/\/kavis_media_test(?=\?|$)/, "/kavis_recovery");
      assert.notEqual(recoveryUrl, testDbUrl);
      const recoveryDb = new PrismaClient({
        adapter: new PrismaPg({ connectionString: recoveryUrl }),
        log: ["error"],
      });
      extraClients.push(recoveryDb);
      const recoveryBefore = await captureTableFingerprints(recoveryDb);

      const recoveryDry = runTsxScript(cliPath, [], {
        ...cliEnv17,
        DATABASE_URL: recoveryUrl,
      });
      assert.equal(recoveryDry.status, 0, `kavis_recovery dry-run failed: ${recoveryDry.stderr}`);
      const parsedRecoveryDry = JSON.parse(recoveryDry.stdout) as {
        database: string;
        mode: string;
        report: MediaCleanupReport;
      };
      assert.equal(parsedRecoveryDry.database, "kavis_recovery");
      assert.equal(parsedRecoveryDry.mode, "dry-run");
      assert.equal(parsedRecoveryDry.report.dryRun, true);

      const recoveryExecUnconfirmed = runTsxScript(cliPath, ["--execute"], {
        ...cliEnv17,
        DATABASE_URL: recoveryUrl,
      });
      assert.equal(recoveryExecUnconfirmed.status, 1);
      assert.equal(recoveryExecUnconfirmed.stdout, "");
      assert.ok(recoveryExecUnconfirmed.stderr.includes("--confirm-database"));
      assert.ok(recoveryExecUnconfirmed.stderr.includes("kavis_recovery"));
      assert.ok(!/postgres(?:ql)?:\/\//i.test(recoveryExecUnconfirmed.stderr));

      const recoveryExecWrongConfirm = runTsxScript(
        cliPath,
        ["--execute", "--confirm-database=kavis_media_test"],
        { ...cliEnv17, DATABASE_URL: recoveryUrl },
      );
      assert.equal(recoveryExecWrongConfirm.status, 1);
      assert.equal(recoveryExecWrongConfirm.stdout, "");
      assert.ok(recoveryExecWrongConfirm.stderr.includes("--confirm-database"));

      assert.deepEqual(await captureTableFingerprints(recoveryDb), recoveryBefore);
      await resetAndVerify("group 17 CLI confirmation safeguards");
      pass("CLI verifies connected DB identity on loopback, allows default dry-run on kavis_recovery and execute on kavis_media_test, and refuses unconfirmed execute against non-test DBs without leaking credentials");
    }

    {
      type IdentityMutation = (entry: StoredFile) => StoredFile;
      const mutations: Array<{ label: string; mutate: IdentityMutation }> = [
        {
          label: "different filePath",
          mutate: (e) => {
            const nextPath = `/clients/kavis-construction/services/${makeAssetFixture().fileName}`;
            return { ...e, filePath: nextPath, url: `https://ik.imagekit.io/saifdev${nextPath}` };
          },
        },
        {
          label: "wrong name",
          mutate: (e) => ({ ...e, name: `other-${e.name}` }),
        },
        {
          label: "missing name field",
          mutate: (e) => {
            const copy: Partial<StoredFile> = { ...e };
            delete copy.name;
            return copy as StoredFile;
          },
        },
        {
          label: "wrong url origin",
          mutate: (e) => ({ ...e, url: `https://evil.example.invalid/saifdev${e.filePath}` }),
        },
        {
          label: "wrong url path",
          mutate: (e) => ({
            ...e,
            url: `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${makeAssetFixture().fileName}`,
          }),
        },
        {
          label: "wrong size",
          mutate: (e) => ({ ...e, size: e.size + 7 }),
        },
        {
          label: "missing size field",
          mutate: (e) => {
            const copy: Partial<StoredFile> = { ...e };
            delete copy.size;
            return copy as StoredFile;
          },
        },
      ];

      for (const prior of ["DELETE_PENDING", "PENDING"] as const) {
        for (const { label, mutate } of mutations) {
          const origExpiry = prior === "PENDING" ? new Date(Date.now() - 45_000) : null;
          const asset = await createAsset({ status: prior, expiresAt: origExpiry });
          const store = new Map<string, StoredFile>();
          seedStore(store, [asset]);
          const mock = makeMockProvider(store, {
            onGet: (fileId) => mutate(defaultGet(fileId, store)),
          });
          const report = await runMediaLifecycleCleanup(
            { dryRun: false },
            { ...baseDeps, provider: mock.provider },
          );
          assert.equal(
            report.counts.skipped_invalid_identity,
            1,
            `expected skipped_invalid_identity for ${prior} ${label}`,
          );
          assert.equal(report.providerDeleteCalls, 0);
          assert.equal(report.providerGetCalls, 1);
          assert.equal(mock.deletes.length, 0);
          assert.equal(store.has(requireFileId(asset)), true);
          assert.deepEqual(anomalyCodesFor(report, asset.id), ["PROVIDER_IDENTITY_MISMATCH"]);
          const row = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } });
          assert.equal(row.status, prior);
          assert.equal(row.expiresAt?.getTime() ?? null, origExpiry?.getTime() ?? null);
          assert.equal(row.deleteAttempts, 0);
          assert.equal(row.lastDeleteAttemptAt, null);
          assert.equal(row.deletionClaimId, null);
          assert.equal(row.deletionClaimedAt, null);
          assert.equal(row.deletedAt, null);
          await clearAssetsOnly();
        }
      }

      const get503Asset = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 60_000),
      });
      const orig503Expiry = (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: get503Asset.id } })).expiresAt;
      const store503 = new Map<string, StoredFile>();
      seedStore(store503, [get503Asset]);
      const mock503 = makeMockProvider(store503, {
        onGet: () => {
          throw httpError(503, "Service Unavailable");
        },
      });
      const r503 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mock503.provider },
      );
      assert.equal(r503.counts.retry_scheduled, 1);
      assert.equal(r503.providerDeleteCalls, 0);
      assert.equal(r503.providerGetCalls, 1);
      assert.equal(mock503.deletes.length, 0);
      assert.equal(findItem(r503, get503Asset.id).error?.status, 503);
      const row503 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: get503Asset.id } });
      assert.equal(row503.status, "PENDING");
      assert.equal(row503.expiresAt?.getTime(), orig503Expiry?.getTime());
      assert.equal(row503.deleteAttempts, 0);
      assert.equal(row503.deletionClaimId, null);
      await clearAssetsOnly();

      const hangAsset = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 90_000),
      });
      const origHangExpiry = (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: hangAsset.id } })).expiresAt;
      const hangStore = new Map<string, StoredFile>();
      seedStore(hangStore, [hangAsset]);
      let hangGets = true;
      let lastGetSignal: AbortSignal | null = null;
      const hangMock = makeMockProvider(hangStore, {
        onGet: (fileId, options, store) => {
          lastGetSignal = options.signal;
          if (hangGets) return new Promise(() => {});
          return defaultGet(fileId, store);
        },
      });
      const rHang = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: hangMock.provider },
      );
      assert.equal(rHang.counts.retry_scheduled, 1);
      assert.equal(rHang.providerDeleteCalls, 0);
      assert.equal(rHang.providerGetCalls, 1);
      assert.ok(lastGetSignal !== null && (lastGetSignal as AbortSignal).aborted, "pre-delete get timeout must abort signal");
      const rowHang = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: hangAsset.id } });
      assert.equal(rowHang.status, "PENDING");
      assert.equal(rowHang.expiresAt?.getTime(), origHangExpiry?.getTime());
      assert.equal(rowHang.deleteAttempts, 0);
      assert.equal(rowHang.deletionClaimId, null);

      hangGets = false;
      const rHealthy = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: hangMock.provider },
      );
      assert.equal(rHealthy.counts.deleted, 1);
      assert.equal(rHealthy.providerDeleteCalls, 1);
      assert.equal(rHealthy.providerGetCalls, 1);
      assert.equal(hangStore.size, 0);
      const rowHealthy = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: hangAsset.id } });
      assert.equal(rowHealthy.deleteAttempts, 1);
      await clearAssetsOnly();

      const expP404 = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 60_000),
      });
      const rExpP404 = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: makeMockProvider(new Map()).provider },
      );
      assert.equal(rExpP404.counts.already_absent, 1);
      assert.equal(rExpP404.providerDeleteCalls, 0);
      assert.equal(rExpP404.providerGetCalls, 1);
      const rowExpP404 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: expP404.id } });
      assert.equal(rowExpP404.status, "DELETED");
      assert.equal(rowExpP404.deleteAttempts, 0);
      assert.equal(rowExpP404.expiresAt, null);
      await clearAssetsOnly();

      const orderAsset = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const orderStore = new Map<string, StoredFile>();
      seedStore(orderStore, [orderAsset]);
      const events: string[] = [];
      const seenOptions: Array<{ kind: string; options: MediaCleanupProviderOptions }> = [];
      const orderMock = makeMockProvider(orderStore, {
        onGet: (fileId, options, store) => {
          events.push("get");
          seenOptions.push({ kind: "get", options });
          return defaultGet(fileId, store);
        },
        onDelete: (fileId, options, store) => {
          events.push("delete");
          seenOptions.push({ kind: "delete", options });
          store.delete(fileId);
        },
      });
      const rOrder = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 2500 },
        { ...baseDeps, provider: orderMock.provider },
      );
      assert.equal(rOrder.counts.deleted, 1);
      assert.deepEqual(events, ["get", "delete"]);
      assert.equal(seenOptions.length, 2);
      for (const { options } of seenOptions) {
        assert.equal(options.maxRetries, 0);
        assert.equal(options.timeout, 2500);
        assert.ok(options.signal instanceof AbortSignal);
        assert.equal(options.signal.aborted, false);
      }
      await clearAssetsOnly();

      const reconcileUrlAsset = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const recStore = new Map<string, StoredFile>();
      seedStore(recStore, [reconcileUrlAsset]);
      let recDeletes = 0;
      const recMock = makeMockProvider(recStore, {
        onDelete: () => {
          recDeletes += 1;
          throw httpError(500, "Internal Server Error");
        },
        onGet: (fileId, _options, store) => {
          if (recDeletes === 0) return defaultGet(fileId, store);
          return {
            ...defaultGet(fileId, store),
            url: `https://evil.example.invalid/saifdev${reconcileUrlAsset.filePath}`,
          };
        },
      });
      const rRec = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 1000 },
        { ...baseDeps, provider: recMock.provider },
      );
      assert.equal(rRec.counts.retry_scheduled, 1);
      assert.equal(rRec.providerDeleteCalls, 1);
      assert.equal(rRec.providerGetCalls, 2);
      assert.deepEqual(anomalyCodesFor(rRec, reconcileUrlAsset.id), ["PROVIDER_IDENTITY_MISMATCH"]);
      const rowRec = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: reconcileUrlAsset.id } });
      assert.equal(rowRec.status, "DELETE_PENDING");
      assert.equal(rowRec.deleteAttempts, 1);
      assert.equal(rowRec.deletedAt, null);

      await resetAndVerify("group 18 fresh pre-delete identity verification");
      pass("Fresh claims verify strict provider identity via pre-delete get (fileId/name/filePath/url/size/width/height) before delete; mismatch/503/timeout release without burning attempts; pre-get 404 finalizes without delete; strict url enforced on reconcile get");
    }

    {
      const a = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const store = new Map<string, StoredFile>();
      seedStore(store, [a]);
      let activeDeletes = 0;
      let maxConcurrentDeletes = 0;
      let resolveHungDelete: (() => void) | null = null;
      const m = makeMockProvider(store, {
        onDelete: (fileId) => {
          activeDeletes += 1;
          maxConcurrentDeletes = Math.max(maxConcurrentDeletes, activeDeletes);
          return new Promise((resolve) => {
            resolveHungDelete = () => {
              store.delete(fileId);
              activeDeletes -= 1;
              resolve(undefined);
            };
          });
        },
      });

      const r1 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m.provider },
      );
      assert.equal(r1.counts.uncertain_pending, 1);
      assert.equal(r1.providerDeleteCalls, 1);
      assert.equal(r1.providerGetCalls, 2);
      assert.equal(activeDeletes, 1);
      assert.equal(maxConcurrentDeletes, 1);
      const row1 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
      assert.equal(row1.status, "DELETING");
      assert.ok(row1.deletionClaimId !== null);
      assert.equal(row1.deleteAttempts, 1);

      const r2 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m.provider },
      );
      assert.equal(r2.selected, 0);
      assert.equal(r2.scanned.activeDeletingSkipped, 1);
      assert.equal(r2.providerDeleteCalls, 0);
      assert.equal(r2.providerGetCalls, 0);
      assert.equal(m.deletes.length, 1);

      await prisma.mediaAsset.update({
        where: { id: a.id },
        data: { deletionClaimedAt: new Date(Date.now() - 10 * 60_000) },
      });
      const r3 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m.provider },
      );
      assert.equal(r3.providerDeleteCalls, 0, "must not dispatch overlapping external delete while prior call is unsettled");
      assert.equal(r3.counts.retry_scheduled, 1);
      assert.equal(m.deletes.length, 1);
      assert.equal(activeDeletes, 1);
      assert.equal(maxConcurrentDeletes, 1);
      const row3 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
      assert.equal(row3.status, "DELETE_PENDING");
      assert.equal(row3.deletionClaimId, null);
      assert.equal(row3.deletionClaimedAt, null);
      assert.equal(row3.deleteAttempts, 1, "in-flight overlap skip must restore burned attempt");

      assert.ok(resolveHungDelete !== null);
      (resolveHungDelete as () => void)();
      await sleep(30);
      assert.equal(activeDeletes, 0);

      const r4 = await runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 120 },
        { ...baseDeps, provider: m.provider },
      );
      assert.equal(r4.counts.already_absent, 1);
      assert.equal(r4.providerDeleteCalls, 0);
      assert.equal(m.deletes.length, 1);
      assert.equal(maxConcurrentDeletes, 1);
      assert.equal(store.size, 0);
      const row4 = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
      assert.equal(row4.status, "DELETED");
      assert.equal(row4.deleteAttempts, 1);
      await clearAssetsOnly();

      const staleLease = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(Date.now() - 15 * 60_000),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(Date.now() - 15 * 60_000),
      });
      const leaseStore = new Map<string, StoredFile>();
      seedStore(leaseStore, [staleLease]);
      let sawRefreshedLease = false;
      const leaseMock = makeMockProvider(leaseStore, {
        onDelete: async (fileId, _options, s) => {
          const observed = await db3.mediaAsset.findUniqueOrThrow({ where: { id: staleLease.id } });
          assert.equal(observed.status, "DELETING");
          assert.ok(observed.deletionClaimId !== null);
          assert.ok(
            observed.deletionClaimedAt !== null &&
              observed.deletionClaimedAt.getTime() > Date.now() - 30_000,
            "deletionClaimedAt must be refreshed at reservation right before external delete",
          );
          assert.equal(observed.deleteAttempts, 2);
          sawRefreshedLease = true;
          s.delete(fileId);
        },
      });
      const rLease = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: leaseMock.provider },
      );
      assert.equal(sawRefreshedLease, true);
      assert.equal(rLease.counts.deleted, 1);
      assert.equal(rLease.providerDeleteCalls, 1);
      await clearAssetsOnly();

      const dbFenceAsset = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const fenceStore = new Map<string, StoredFile>();
      seedStore(fenceStore, [dbFenceAsset]);
      const takeoverClaimId = randomUUID();
      const fenceMock = makeMockProvider(fenceStore, {
        onDelete: async (fileId, _options, s) => {
          await db3.mediaAsset.update({
            where: { id: dbFenceAsset.id },
            data: { deletionClaimId: takeoverClaimId },
          });
          s.delete(fileId);
        },
      });
      const rFence = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: fenceMock.provider },
      );
      assert.equal(rFence.counts.skipped_claimed, 1);
      assert.equal(rFence.providerDeleteCalls, 1);
      assert.equal(fenceStore.size, 0);
      const rowFence = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: dbFenceAsset.id } });
      assert.equal(rowFence.status, "DELETING");
      assert.equal(rowFence.deletionClaimId, takeoverClaimId);
      assert.equal(rowFence.deletedAt, null);
      await clearAssetsOnly();

      const postFenceAsset = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const postFenceStore = new Map<string, StoredFile>();
      seedStore(postFenceStore, [postFenceAsset]);
      const rPostFence = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: makeMockProvider(postFenceStore).provider },
      );
      assert.equal(rPostFence.counts.deleted, 1);

      await resetAndVerify("group 19 external-operation fencing");
      pass("Non-cooperative hung delete never overlaps a second external delete after lease expiry (in-process registry + attempt restore + lease refresh on unsettled timeout); stale delete refreshes lease at reservation; DB claim fence fences DB finalize only");
    }

    {
      const stuckBase = new Date("2020-01-01T00:00:00.000Z");
      const eligibleBase = new Date("2020-01-02T00:00:00.000Z");

      const exhaustedRows: MediaAsset[] = [];
      for (let i = 0; i < 30; i += 1) {
        exhaustedRows.push(
          await createAsset({
            status: "DELETE_PENDING",
            expiresAt: null,
            deleteAttempts: 3,
            lastDeleteAttemptAt: new Date(stuckBase.getTime() - 60_000),
          }),
        );
      }
      const invalidRows: MediaAsset[] = [];
      for (let i = 0; i < 30; i += 1) {
        const fixture = makeAssetFixture();
        invalidRows.push(
          await createAsset({
            status: "DELETE_PENDING",
            expiresAt: null,
            filePath: fixture.filePath,
            url: fixture.url,
          }),
        );
      }
      const referencedRows: MediaAsset[] = [];
      for (let i = 0; i < 30; i += 1) {
        const row = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
        await createCmsReference("SiteContent", { publicId: requireFileId(row), url: null });
        referencedRows.push(row);
      }
      const eligibleRows: MediaAsset[] = [];
      for (let i = 0; i < 25; i += 1) {
        eligibleRows.push(await createAsset({ status: "DELETE_PENDING", expiresAt: null }));
      }

      const stuckIds = [...exhaustedRows, ...invalidRows, ...referencedRows].map((r) => r.id);
      const invalidStuckIds = invalidRows.map((r) => r.id);
      await prisma.$executeRaw(
        Prisma.sql`UPDATE media_assets SET updated_at = ${stuckBase} WHERE id IN (${Prisma.join(stuckIds)})`,
      );
      assert.ok(invalidStuckIds.length === invalidRows.length);
      for (const r of invalidRows) {
        await prisma.$executeRaw(
          Prisma.sql`UPDATE media_assets SET file_path = ${`/outside/${r.fileName}`}, url = ${`https://ik.imagekit.io/saifdev/outside/${r.fileName}`} WHERE id = ${r.id}`,
        );
      }
      await prisma.$executeRaw(
        Prisma.sql`UPDATE media_assets SET updated_at = ${eligibleBase} WHERE id IN (${Prisma.join(eligibleRows.map((r) => r.id))})`,
      );

      const beforeIds = [...stuckIds, ...eligibleRows.map((r) => r.id)];
      const beforeAll = await prisma.mediaAsset.findMany({
        where: { id: { in: beforeIds } },
        orderBy: { id: "asc" },
      });
      assert.equal(beforeAll.length, 115);

      const store = new Map<string, StoredFile>();
      seedStore(store, eligibleRows);
      const stuckFileIds = new Set(
        [...exhaustedRows, ...invalidRows, ...referencedRows].map((r) => requireFileId(r)),
      );
      const mock = makeMockProvider(store, {
        onDelete: (fileId, _options, s) => {
          assert.ok(!stuckFileIds.has(fileId), `stuck asset ${fileId} must never reach provider delete`);
          s.delete(fileId);
        },
      });

      const dry = await runMediaLifecycleCleanup(
        { dryRun: true, batchSize: 20 },
        { ...baseDeps, provider: mock.provider },
      );
      assert.equal(dry.selected, 20);
      assert.equal(dry.items.length, 20);
      assert.equal(dry.providerDeleteCalls, 0);
      assert.equal(dry.providerGetCalls, 0);
      assert.deepEqual(
        await prisma.mediaAsset.findMany({ where: { id: { in: beforeIds } }, orderBy: { id: "asc" } }),
        beforeAll,
        "dry-run must not rotate or modify any rows",
      );

      const eligibleIdSet = new Set(eligibleRows.map((r) => r.id));
      const eligibleFileIdSet = new Set(eligibleRows.map((r) => requireFileId(r)));
      let runsUsed = 0;
      let deletedEligibleCount = 0;
      while (deletedEligibleCount < 25 && runsUsed < 8) {
        const run = await runMediaLifecycleCleanup(
          { dryRun: false, batchSize: 20 },
          { ...baseDeps, provider: mock.provider },
        );
        runsUsed += 1;
        assert.ok(run.selected <= 20 && run.items.length <= 20);
        assert.equal(run.counts.failed_error, 0);
        deletedEligibleCount = await prisma.mediaAsset.count({
          where: { id: { in: [...eligibleIdSet] }, status: "DELETED" },
        });
      }
      assert.equal(deletedEligibleCount, 25);
      assert.ok(runsUsed <= 7, `expected all 25 eligible rows deleted within 7 runs, took ${runsUsed}`);

      assert.equal(mock.deletes.length, 25);
      assert.equal(new Set(mock.deletes).size, 25);
      for (const deletedFileId of mock.deletes) {
        assert.ok(eligibleFileIdSet.has(deletedFileId));
      }
      assert.equal(store.size, 0);

      const afterStuck = await prisma.mediaAsset.findMany({
        where: { id: { in: stuckIds } },
        orderBy: { id: "asc" },
      });
      assert.equal(afterStuck.length, 90);
      const beforeStuckById = new Map(
        beforeAll.filter((r) => stuckFileIds.has(requireFileId(r))).map((r) => [r.id, r]),
      );
      for (const row of afterStuck) {
        const before = beforeStuckById.get(row.id);
        assert.ok(before);
        assert.equal(row.status, "DELETE_PENDING");
        assert.equal(row.deletedAt, null);
        assert.equal(row.deleteAttempts, before.deleteAttempts);
        assert.equal(row.lastDeleteAttemptAt?.getTime() ?? null, before.lastDeleteAttemptAt?.getTime() ?? null);
        assert.equal(row.deletionClaimId, null);
        assert.equal(row.deletionClaimedAt, null);
        assert.ok(row.updatedAt.getTime() > before.updatedAt.getTime());
      }

      await resetAndVerify("group 20 anti-starvation queue rotation");
      pass("Anti-starvation rotation: 90 non-actionable exhausted/invalid/referenced rows never starve 25 eligible rows under batch limit 20 (all 25 deleted within <=7 runs, stuck rows keep claim/lifecycle fields untouched with only updatedAt rotated)");
    }

    {
      const { getImageKitMediaConfig } = await import("../src/lib/media/config");
      assert.equal(getImageKitMediaConfig().urlEndpoint, SYNTHETIC_CONFIG.urlEndpoint);
      assert.equal(getImageKitMediaConfig().rootFolder, SYNTHETIC_CONFIG.rootFolder);
      const { createAdminService } = await import("../src/lib/services/repository");
      const { createServiceSchema } = await import("../src/validations/service");

      const uploader = await createUser();
      const a = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() - 60_000),
        uploadedById: uploader.id,
      });
      const store = new Map<string, StoredFile>();
      seedStore(store, [a]);
      let releaseDelete!: () => void;
      let notifyDeleteEntered!: () => void;
      const deleteEntered = new Promise<void>((resolve) => {
        notifyDeleteEntered = resolve;
      });
      const deleteBarrier = new Promise<void>((resolve) => {
        releaseDelete = resolve;
      });
      const mock = makeMockProvider(store, {
        onDelete: async (fileId, _options, s) => {
          notifyDeleteEntered();
          await deleteBarrier;
          s.delete(fileId);
        },
      });

      const workerPromise = runMediaLifecycleCleanup(
        { dryRun: false, providerTimeoutMs: 15_000 },
        { ...baseDeps, provider: mock.provider },
      );
      await deleteEntered;

      const inflightRow = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
      assert.equal(inflightRow.status, "DELETING");
      assert.ok(inflightRow.deletionClaimId !== null);
      assert.equal(inflightRow.deleteAttempts, 1);

      await assert.rejects(
        runSerializable((tx) => attachRegisteredMedia(tx, inputFor(a, uploader.id))),
        (error: unknown) =>
          error instanceof MediaAttachmentError &&
          error.code === "SERVICE_MEDIA_CONFLICT" &&
          error.status === 409,
      );

      const serviceInput = (label: string, imagePublicId: string) =>
        createServiceSchema.parse({
          title: `B2 CMS Guard ${label}`,
          slug: `b2-cms-${randomUUID()}`,
          category: "Home Renovation",
          shortDescription: "Short desc",
          fullDescription: "Full description",
          badgeLabel: "Badge",
          serviceInfo: [{ iconKey: "home", label: "Info" }],
          deliverables: ["One"],
          sortOrder: 1,
          isActive: true,
          imagePublicId,
        });

      const serviceCountBefore = await prisma.service.count();
      await assert.rejects(
        createAdminService(serviceInput("deleting", requireFileId(a)), uploader.id),
        (error: unknown) =>
          error instanceof MediaAttachmentError &&
          error.code === "SERVICE_MEDIA_CONFLICT" &&
          error.status === 409,
      );
      assert.equal(await prisma.service.count(), serviceCountBefore);

      const positive = await createAsset({
        status: "PENDING",
        expiresAt: new Date(Date.now() + 3_600_000),
        uploadedById: uploader.id,
      });
      const positiveService = await createAdminService(
        serviceInput("positive-control", requireFileId(positive)),
        uploader.id,
      );
      tracked.serviceIds.add(positiveService.id);
      assert.equal(
        (await prisma.mediaAsset.findUniqueOrThrow({ where: { id: positive.id } })).status,
        "ATTACHED",
      );

      releaseDelete();
      const workerReport = await workerPromise;
      assert.equal(workerReport.counts.deleted, 1);
      assert.equal(workerReport.providerDeleteCalls, 1);
      assert.equal(workerReport.providerGetCalls, 1);
      const aFinal = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
      assert.equal(aFinal.status, "DELETED");
      assert.equal(aFinal.deleteAttempts, 1);
      await resetAndVerify("group 21 CMS DELETING rejection");

      const uploader2 = await createUser();
      const staleClaimed = await createAsset({
        status: "DELETING",
        expiresAt: null,
        deletionClaimId: randomUUID(),
        deletionClaimedAt: new Date(Date.now() - 15 * 60_000),
        deleteAttempts: 1,
        lastDeleteAttemptAt: new Date(Date.now() - 15 * 60_000),
        uploadedById: uploader2.id,
      });
      await assert.rejects(
        runSerializable((tx) => attachRegisteredMedia(tx, inputFor(staleClaimed, uploader2.id))),
        (error: unknown) =>
          error instanceof MediaAttachmentError &&
          error.code === "SERVICE_MEDIA_CONFLICT" &&
          error.status === 409,
      );

      const cmsRow = await createCmsReference("Service", { publicId: null, url: null });
      const sqlAffected = await prisma.$executeRaw`
        UPDATE services
        SET image_public_id = ${requireFileId(staleClaimed)}, image_url = ${staleClaimed.url}
        WHERE id = ${String(cmsRow.sourceId)}
      `;
      assert.equal(sqlAffected, 1, "direct SQL bypass writes reference to DELETING asset without FK/trigger error");

      const storeD = new Map<string, StoredFile>();
      seedStore(storeD, [staleClaimed]);
      const mockD = makeMockProvider(storeD);
      const rSqlBypass = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mockD.provider },
      );
      assert.equal(rSqlBypass.counts.skipped_referenced, 1);
      assert.equal(rSqlBypass.providerDeleteCalls, 0);
      assert.equal(rSqlBypass.providerGetCalls, 0);
      assert.equal(mockD.deletes.length, 0);
      assert.deepEqual(anomalyCodesFor(rSqlBypass, staleClaimed.id), ["REFERENCED_ASSET_PROTECTED"]);
      const rSqlAnomaly = rSqlBypass.anomalies.find(
        (x) => x.assetId === staleClaimed.id && x.code === "REFERENCED_ASSET_PROTECTED",
      );
      assert.equal(rSqlAnomaly?.referenceCounts?.Service, 1);
      const rowD = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: staleClaimed.id } });
      assert.equal(rowD.status, "DELETING");
      assert.equal(rowD.deletedAt, null);
      assert.equal(rowD.deletionClaimId, staleClaimed.deletionClaimId);
      assert.equal(
        (await prisma.service.findUniqueOrThrow({ where: { id: String(cmsRow.sourceId) } })).imagePublicId,
        requireFileId(staleClaimed),
      );

      const alreadyDeleted = await createAsset({
        status: "DELETED",
        expiresAt: null,
        deletedAt: new Date(),
        uploadedById: uploader2.id,
      });
      const cmsRow2 = await createCmsReference("Service", { publicId: null, url: null });
      const sqlAffected2 = await prisma.$executeRaw`
        UPDATE services
        SET image_public_id = ${requireFileId(alreadyDeleted)}, image_url = ${alreadyDeleted.url}
        WHERE id = ${String(cmsRow2.sourceId)}
      `;
      assert.equal(sqlAffected2, 1, "direct SQL can even reference a DELETED asset (no DB FK/trigger)");
      await resetAndVerify("group 21 direct SQL bypass and DB reference protection");

      const e = await createAsset({ status: "DELETE_PENDING", expiresAt: null });
      const cmsLate = await createCmsReference("Service", { publicId: null, url: null });
      const lateServiceId = String(cmsLate.sourceId);
      const storeE = new Map<string, StoredFile>();
      seedStore(storeE, [e]);
      const eFileId = requireFileId(e);
      const eUrl = e.url as string;
      const mockE = makeMockProvider(storeE, {
        onDelete: async (fileId, _options, s) => {
          await prisma.$executeRaw`
            UPDATE services
            SET image_public_id = ${eFileId}, image_url = ${eUrl}
            WHERE id = ${lateServiceId}
          `;
          s.delete(fileId);
        },
      });
      const rTocTou = await runMediaLifecycleCleanup(
        { dryRun: false },
        { ...baseDeps, provider: mockE.provider },
      );
      assert.equal(rTocTou.counts.deleted, 1);
      assert.equal(rTocTou.providerDeleteCalls, 1);
      assert.equal(mockE.deletes.length, 1);
      assert.equal(storeE.has(eFileId), false);
      const rowE = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: e.id } });
      assert.equal(rowE.status, "DELETED");
      assert.ok(rowE.deletedAt instanceof Date);
      const lateAnomaly = rTocTou.anomalies.find(
        (x) => x.assetId === e.id && x.code === "REFERENCED_ASSET_PROTECTED",
      );
      assert.ok(lateAnomaly, "post-delete CMS reference must emit REFERENCED_ASSET_PROTECTED anomaly");
      assert.equal(lateAnomaly.referenceCounts?.Service, 1);
      assert.equal(
        (await prisma.service.findUniqueOrThrow({ where: { id: lateServiceId } })).imagePublicId,
        eFileId,
      );

      await resetAndVerify("group 21 TOCTOU post-delete anomaly");
      pass("CMS attach guard rejects DELETING (direct guard + createAdminService, positive control passes) and DELETED; direct SQL bypasses app guard with no DB FK/trigger and committed pre-delete refs block deletion, but TOCTOU post-delete reference is detective-only (remote delete completed, anomaly reported, CMS row untouched)");
    }

    console.log(`SUMMARY: ${passedGroups} media lifecycle cleanup groups passed.`);
  } catch (error) {
    testFailure = error;
  }

  const cleanupFailures: unknown[] = [];
  try {
    await cleanup();
    await sweepNonBaselineRows();
  } catch (error) {
    cleanupFailures.push(error);
  }

  for (const client of extraClients) {
    try {
      await client.$disconnect();
    } catch (error) {
      cleanupFailures.push(error);
    }
  }

  for (const file of tempPaths) {
    try {
      rmSync(file, { force: true });
    } catch (error) {
      cleanupFailures.push(error);
    }
  }

  try {
    const after = await captureFingerprint();
    console.log("Post-run fingerprint:", JSON.stringify(after));
    assert.deepEqual(after, baseline, "final fingerprint mismatch");
    assert.equal(baseline.login_rate_limits.count, 15);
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

main().catch((e) => {
  console.error("ERROR:", sanitizeError(e));
  process.exit(1);
});
