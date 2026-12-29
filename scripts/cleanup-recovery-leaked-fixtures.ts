import "dotenv/config";
import assert from "node:assert/strict";

import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/db";
import {
  FINGERPRINT_TABLES,
  captureTableFingerprints,
  sanitizeError,
  type FingerprintTable,
} from "./db-test-harness";

const EXPECTED_DATABASE = "kavis_recovery";

const TEST_USERS = [
  {
    id: "e4b3d455-e37a-4060-b2bc-5dcb1d9450e3",
    name: "Reference Concurrency Test",
    email: "ref-test-a6e43e98-99ae-46ac-9875-f24d79df50a7@example.invalid",
    passwordHash: "sanitized-test-hash",
    isActive: true,
    createdAt: "2026-12-28T18:00:37.223Z",
  },
  {
    id: "9b0ea722-830c-4965-aa0b-83662db8c038",
    name: "Reference Concurrency Test",
    email: "ref-test-259143ce-da8b-4e4a-9fd3-e639eaf66ba3@example.invalid",
    passwordHash: "sanitized-test-hash",
    isActive: true,
    createdAt: "2026-12-28T18:01:19.244Z",
  },
] as const;

const TEST_SERVICES = [
  {
    id: "04ae66e8-66f8-4e9d-be94-ea94685f190d",
    title: "Ref Test Svc A",
    slug: "ref-svc-a-bd38c038-0f65-4798-9fc0-5d9879d1606d",
    category: "test",
    isActive: true,
    imagePublicId: null,
    imageUrl: null,
    createdAt: "2026-12-28T18:00:37.461Z",
  },
  {
    id: "03b6a638-0f74-456c-8876-205e094d2990",
    title: "Ref Test Svc A",
    slug: "ref-svc-a-78e55a82-d73c-4885-b43e-5148446c6068",
    category: "test",
    isActive: true,
    imagePublicId: null,
    imageUrl: null,
    createdAt: "2026-12-28T18:01:19.355Z",
  },
] as const;

const TEST_ASSETS = [
  {
    id: "8952b24f-5d85-46b7-95a0-d88292fec6f5",
    fileKey: "2a630570-9e54-4ff8-b09e-5cb2979f4542",
    fileName: "f79d3cbd-5fdf-44b2-bdec-535070036c6f.png",
    filePath: "/clients/kavis-construction/services/0a3b4a7f-80a1-4999-b726-ba5fa1e3561c.png",
    destination: "services",
    status: "PENDING",
    fileId: "ik_g_db_472ac9fc-f8a4-48c1-86cc-087a2efd8e5a",
    url: "https://ik.imagekit.io/saifdev/clients/kavis-construction/services/c6b21c7a-5f9a-47b6-86df-b219c0bb91bc.png?updatedAt=1700000000000",
    uploadedById: "e4b3d455-e37a-4060-b2bc-5dcb1d9450e3",
    createdAt: "2026-12-28T18:00:37.487Z",
  },
  {
    id: "7c91de8e-cb80-411d-9630-9faefe980c23",
    fileKey: "f97997b6-a2ab-419e-9202-a1a9527eaad0",
    fileName: "64e6bf61-9b7c-4905-80cd-3f898797909b.png",
    filePath: "/clients/kavis-construction/services/9d87aaee-9378-4de6-b41d-d7faf36cf811.png",
    destination: "services",
    status: "PENDING",
    fileId: "ik_g_db_d494b192-01dc-4403-a70f-de06c124125c",
    url: "https://ik.imagekit.io/saifdev/clients/kavis-construction/services/fc07f6d6-ebc8-484a-b5a2-e8960972eff6.png?updatedAt=1700000000000",
    uploadedById: "9b0ea722-830c-4965-aa0b-83662db8c038",
    createdAt: "2026-12-28T18:01:19.376Z",
  },
] as const;

const CMS_REFERENCE_COLUMNS: ReadonlyArray<{
  table: FingerprintTable;
  idColumn: string;
  urlColumn: string;
}> = [
  { table: "site_content", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "banners", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "services", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "projects", idColumn: "cover_image_public_id", urlColumn: "cover_image_url" },
  { table: "project_images", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "blogs", idColumn: "image_public_id", urlColumn: "image_url" },
  { table: "site_settings", idColumn: "logo_public_id", urlColumn: "logo_url" },
];

const UTC_ISO = `to_char(to_timestamp(extract(epoch from created_at)) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt"`;

async function main() {
  const rawUrl = process.env.DATABASE_URL;
  assert.ok(rawUrl, "DATABASE_URL is not configured");
  const parsed = new URL(rawUrl);
  assert.equal(parsed.hostname, "localhost", "cleanup requires localhost");
  assert.equal(parsed.pathname, `/${EXPECTED_DATABASE}`, "cleanup requires exact /kavis_recovery target");

  const [{ currentDatabase, inRecovery }] = await prisma.$queryRaw<
    { currentDatabase: string; inRecovery: boolean }[]
  >`SELECT current_database() AS "currentDatabase", pg_is_in_recovery() AS "inRecovery"`;
  assert.equal(currentDatabase, EXPECTED_DATABASE);
  assert.equal(inRecovery, false);

  const userIds = TEST_USERS.map((u) => u.id);
  const serviceIds = TEST_SERVICES.map((s) => s.id);
  const assetIds = TEST_ASSETS.map((a) => a.id);

  const users = await prisma.$queryRaw<
    {
      id: string;
      name: string;
      email: string;
      passwordHash: string;
      isActive: boolean;
      createdAt: string;
    }[]
  >(Prisma.sql`SELECT id, name, email, password_hash AS "passwordHash", is_active AS "isActive", ${Prisma.raw(UTC_ISO)} FROM users WHERE id IN (${Prisma.join([...userIds])})`);
  assert.equal(users.length, 2, "expected exactly 2 test users");
  for (const expected of TEST_USERS) {
    const actual = users.find((u) => u.id === expected.id);
    assert.ok(actual, `missing test user ${expected.id}`);
    assert.deepEqual(actual, { ...expected }, `test user attributes differ for ${expected.id}`);
  }

  const services = await prisma.$queryRaw<
    {
      id: string;
      title: string;
      slug: string;
      category: string;
      isActive: boolean;
      imagePublicId: string | null;
      imageUrl: string | null;
      createdAt: string;
    }[]
  >(Prisma.sql`SELECT id, title, slug, category, is_active AS "isActive", image_public_id AS "imagePublicId", image_url AS "imageUrl", ${Prisma.raw(UTC_ISO)} FROM services WHERE id IN (${Prisma.join([...serviceIds])})`);
  assert.equal(services.length, 2, "expected exactly 2 test services");
  for (const expected of TEST_SERVICES) {
    const actual = services.find((s) => s.id === expected.id);
    assert.ok(actual, `missing test service ${expected.id}`);
    assert.deepEqual(actual, { ...expected }, `test service attributes differ for ${expected.id}`);
  }

  const assets = await prisma.$queryRaw<
    {
      id: string;
      fileKey: string;
      fileName: string;
      filePath: string;
      destination: string;
      status: string;
      fileId: string | null;
      url: string | null;
      uploadedById: string | null;
      createdAt: string;
    }[]
  >(Prisma.sql`SELECT id, file_key AS "fileKey", file_name AS "fileName", file_path AS "filePath", destination, status, file_id AS "fileId", url, uploaded_by_id AS "uploadedById", ${Prisma.raw(UTC_ISO)} FROM media_assets WHERE id IN (${Prisma.join([...assetIds])})`);
  assert.equal(assets.length, 2, "expected exactly 2 synthetic media assets");
  for (const expected of TEST_ASSETS) {
    const actual = assets.find((a) => a.id === expected.id);
    assert.ok(actual, `missing synthetic media asset ${expected.id}`);
    assert.deepEqual(actual, { ...expected }, `synthetic media asset attributes differ for ${expected.id}`);
  }

  assert.deepEqual(
    new Set(assets.map((a) => a.uploadedById)),
    new Set(userIds),
    "asset ownership must map one-to-one to the two test users",
  );

  const [{ testServiceEnquiries }] = await prisma.$queryRaw<
    { testServiceEnquiries: number }[]
  >(Prisma.sql`SELECT COUNT(*)::int AS "testServiceEnquiries" FROM enquiries WHERE service_id IN (${Prisma.join([...serviceIds])})`);
  assert.equal(testServiceEnquiries, 0, "test services must have zero enquiries");

  for (const asset of TEST_ASSETS) {
    for (const { table, idColumn, urlColumn } of CMS_REFERENCE_COLUMNS) {
      const rows = await prisma.$queryRaw<{ count: number }[]>(
        Prisma.sql`SELECT COUNT(*)::int AS count FROM ${Prisma.raw(`"${table}"`)} WHERE ${Prisma.raw(idColumn)} = ${asset.fileId} OR ${Prisma.raw(urlColumn)} = ${asset.url}`,
      );
      assert.equal(rows[0].count, 0, `unexpected CMS reference in ${table} for asset ${asset.id}`);
    }
  }

  const beforeFull = await captureTableFingerprints(prisma);
  const beforeLegitimate = await captureTableFingerprints(prisma, FINGERPRINT_TABLES, {
    users: userIds,
    services: serviceIds,
    media_assets: assetIds,
  });

  const expectedCounts = Object.fromEntries(
    Object.entries(beforeFull).map(([table, row]) => [
      table,
      table === "users" || table === "services"
        ? row.count - 2
        : table === "media_assets"
          ? row.count - 2
          : row.count,
    ]),
  );

  console.log("Verified target:", `${parsed.hostname}/${EXPECTED_DATABASE}`);
  console.log("Pre-cleanup counts:", JSON.stringify(Object.fromEntries(
    Object.entries(beforeFull).map(([table, row]) => [table, row.count]),
  )));
  console.log("Expected post-cleanup counts:", JSON.stringify(expectedCounts));
  console.log("Legitimate-record fingerprint:", JSON.stringify(beforeLegitimate));

  const apply = process.argv.includes("--apply");
  if (!apply) {
    console.log("PLAN ONLY: no deletion executed; pass --apply after explicit approval.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      let assetDeletes = 0;
      for (const expected of TEST_ASSETS) {
        assetDeletes += await tx.$executeRaw`DELETE FROM "media_assets" WHERE id = ${expected.id} AND file_key = ${expected.fileKey} AND status = ${expected.status} AND file_id = ${expected.fileId} AND uploaded_by_id = ${expected.uploadedById}`;
      }
      assert.equal(assetDeletes, 2, "expected exactly 2 media_asset deletions");

      let serviceDeletes = 0;
      for (const expected of TEST_SERVICES) {
        serviceDeletes += await tx.$executeRaw`DELETE FROM "services" WHERE id = ${expected.id} AND title = ${expected.title} AND slug = ${expected.slug} AND category = ${expected.category} AND image_public_id IS NULL AND image_url IS NULL`;
      }
      assert.equal(serviceDeletes, 2, "expected exactly 2 service deletions");

      let userDeletes = 0;
      for (const expected of TEST_USERS) {
        userDeletes += await tx.$executeRaw`DELETE FROM "users" WHERE id = ${expected.id} AND name = ${expected.name} AND email = ${expected.email} AND password_hash = ${expected.passwordHash}`;
      }
      assert.equal(userDeletes, 2, "expected exactly 2 user deletions");

      const afterFingerprint = await captureTableFingerprints(tx);
      assert.deepEqual(
        afterFingerprint,
        beforeLegitimate,
        "post-cleanup fingerprint differs from legitimate-record baseline",
      );
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  console.log("APPLIED: 2 media_assets, 2 services, 2 users deleted; legitimate records preserved.");
}

void main()
  .catch((error) => {
    console.error("ERROR:", sanitizeError(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
