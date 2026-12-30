import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { assertLocalTestDatabase, assertTestBaseUrlNotProduction } from "@/lib/db-guard";
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/db";
import {
  captureTableFingerprints,
  type Fingerprint,
} from "./db-test-harness";
import { SERVICE_CTA_LABEL } from "../src/lib/services/constants";
import { createAdminService } from "../src/lib/services/repository";
import { SERVICE_FALLBACK_IMAGE } from "../src/lib/services/serializer";
import type { CreateServiceInput } from "../src/validations/service";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const runId = randomUUID().slice(0, 8);
const prefix = `pub-api-${runId}`;
const createdServiceIds: string[] = [];

const PUBLIC_KEYS = [
  "id",
  "slug",
  "category",
  "badgeLabel",
  "title",
  "shortDescription",
  "fullDescription",
  "image",
  "serviceInfo",
  "deliverables",
  "ctaLabel",
].sort();
const FORBIDDEN_KEYS = [
  "isActive",
  "sortOrder",
  "imagePublicId",
  "createdAt",
  "updatedAt",
  "enquiryCount",
  "description",
  "stack",
  "meta",
];

let passedChecks = 0;

function pass(message: string): void {
  passedChecks += 1;
  console.log(`PASS: ${message}`);
}

function check(message: string, condition: boolean): void {
  assert.ok(condition, message);
  pass(message);
}

function assertPublicShape(item: Record<string, unknown>): void {
  assert.deepEqual(
    Object.keys(item).sort(),
    PUBLIC_KEYS,
    "Public service must contain only approved fields"
  );
  for (const key of FORBIDDEN_KEYS) {
    assert.ok(!(key in item), `Forbidden public field present: ${key}`);
  }
  assert.deepEqual(Object.keys(item.image as object).sort(), ["alt", "src"]);
  assert.equal(item.ctaLabel, SERVICE_CTA_LABEL);
}

async function request(path: string): Promise<{
  status: number;
  body: Record<string, unknown>;
  headers: Headers;
}> {
  const response = await fetch(`${BASE}${path}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  assertNoRedirect(response, path);
  const text = await response.text();
  let body: Record<string, unknown>;

  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Non-JSON response (${response.status}) for ${path}: ${text.slice(0, 200)}`);
  }

  return { status: response.status, body, headers: response.headers };
}

function assertNoRedirect(response: Response, label: string): void {
  assert.ok(
    response.status < 300 || response.status >= 400,
    `Unexpected redirect (${response.status}) for ${label}`,
  );
  assert.equal(response.headers.get("location"), null, `Unexpected Location header for ${label}`);
}

async function verifyTestEnvironment(): Promise<void> {
  assert.equal(process.env.NODE_ENV, "test");
  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  assert.ok(["postgres:", "postgresql:"].includes(databaseUrl.protocol));
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(databaseUrl.hostname.toLowerCase()));
  assert.equal(databaseUrl.pathname, "/kavis_media_test");
  assert.ok(databaseUrl.username.length > 0 && databaseUrl.password.length > 0);

  await assertLocalTestDatabase();
  await assertTestBaseUrlNotProduction();

  const baseUrl = new URL(BASE);
  assert.equal(baseUrl.protocol, "http:");
  assert.ok(["localhost", "127.0.0.1", "::1"].includes(baseUrl.hostname.toLowerCase()));
  assert.equal(baseUrl.username, "");
  assert.equal(baseUrl.password, "");
  assert.equal(baseUrl.pathname, "/");
  assert.equal(baseUrl.search, "");
  assert.equal(baseUrl.hash, "");

  const [identity] = await prisma.$queryRaw<
    Array<{
      database: string;
      currentUser: string;
      sessionUser: string;
      inRecovery: boolean;
    }>
  >`SELECT current_database() AS database, current_user AS "currentUser", session_user AS "sessionUser", pg_is_in_recovery() AS "inRecovery"`;

  assert.equal(identity?.database, "kavis_media_test");
  assert.equal(identity.currentUser, decodeURIComponent(databaseUrl.username));
  assert.equal(identity.sessionUser, decodeURIComponent(databaseUrl.username));
  assert.equal(identity.inRecovery, false);
  console.log(
    `VERIFIED DB: database=${identity.database}, user=${identity.currentUser}, host=${databaseUrl.hostname}, recovery=${identity.inRecovery}`,
  );
  console.log(`VERIFIED BASE: ${baseUrl.origin} (redirects disabled and rejected)`);
}

async function captureFingerprints(): Promise<Fingerprint> {
  return prisma.$transaction(
    async (tx) => captureTableFingerprints(tx),
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

function payload(overrides: Partial<CreateServiceInput> = {}): CreateServiceInput {
  return {
    title: `${prefix} Test Service`,
    category: "Kitchen Renovation",
    shortDescription: "Scoped public endpoint test description.",
    fullDescription: "Scoped public endpoint full description for integration testing.",
    badgeLabel: "Test Badge",
    serviceInfo: [{ iconKey: "home", label: "Planning" }],
    deliverables: ["Site check", "Handover"],
    altText: null,
    imagePublicId: null,
    sortOrder: 20,
    isActive: true,
    ...overrides,
  };
}

async function cleanup(): Promise<number> {
  const deleted = await prisma.service.deleteMany({
    where: {
      OR: [
        { id: { in: createdServiceIds } },
        { slug: { startsWith: prefix } },
      ],
    },
  });
  return deleted.count;
}

async function main(): Promise<void> {
  await verifyTestEnvironment();
  const beforeFingerprints = await captureFingerprints();
  assert.equal(
    await prisma.service.count({ where: { slug: { startsWith: prefix } } }),
    0,
  );

  let testFailed = false;
  let testError: unknown;
  let cleanupError: unknown;
  let fingerprintError: unknown;
  let cleanupCount = 0;

  try {
  const canonicalBefore = (
    await prisma.service.findMany({
      where: {
        slug: {
          in: [
            "home-renovation",
            "bathroom-renovation",
            "kitchen-renovation",
            "waterproofing",
            "full-house-renovation",
          ],
        },
      },
      select: { id: true, slug: true },
    })
  ).map((row) => `${row.id}:${row.slug}`);
  check("five canonical seeded services exist before public tests", canonicalBefore.length === 5);

  const fallbackImageResponse = await fetch(`${BASE}${SERVICE_FALLBACK_IMAGE}`, {
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  assertNoRedirect(fallbackImageResponse, SERVICE_FALLBACK_IMAGE);
  const fallbackImageBytes = await fallbackImageResponse.arrayBuffer();
  check(
    "fallback image URL is browser-accessible",
    fallbackImageResponse.status === 200 &&
      (fallbackImageResponse.headers.get("content-type") ?? "").startsWith("image/") &&
      fallbackImageBytes.byteLength > 0
  );

  const list = await request("/api/public/services");
  check(
    "unauthenticated GET /api/public/services returns 200 no-store envelope",
    list.status === 200 &&
      list.body.success === true &&
      list.headers.get("cache-control") === "no-store" &&
      Array.isArray((list.body.data as { items: unknown[] }).items)
  );
  const initialItems = (list.body.data as { items: Array<Record<string, unknown>> }).items;
  check(
    "all five canonical services are public with verified fallback image",
    initialItems.length === 5 &&
      initialItems.every((item) => item.image && (item.image as { src: string }).src === SERVICE_FALLBACK_IMAGE)
  );
  assertPublicShape(initialItems[0]);
  pass("public response contains only approved fields");

  const invalidQueries = [
    "page=0",
    "page=-1",
    "pageSize=0",
    "pageSize=21",
    "sortBy=createdAt",
    "sortBy=updatedAt",
    "sortDir=sideways",
    "category=Unknown",
    "isActive=true",
    "unknown=1",
    "page=1&page=2",
    "search=",
  ];
  let allInvalidRejected = true;
  for (const query of invalidQueries) {
    const response = await request(`/api/public/services?${query}`);
    if (
      response.status !== 400 ||
      response.body.success !== false ||
      response.body.code !== "VALIDATION_ERROR" ||
      response.headers.get("cache-control") !== "no-store" ||
      "stack" in response.body ||
      "meta" in response.body
    ) {
      allInvalidRejected = false;
      console.error(`Unexpected response for ?${query}:`, response.status, response.body);
      break;
    }
  }
  check("invalid public queries return 400 VALIDATION_ERROR no-store", allInvalidRejected);

  const categoryCanonical = await request(
    "/api/public/services?category=Waterproofing"
  );
  const categoryItems = (categoryCanonical.body.data as { items: Array<Record<string, unknown>> }).items;
  check(
    "canonical category filter returns only matching active service",
    categoryCanonical.status === 200 &&
      categoryItems.length === 1 &&
      categoryItems[0].slug === "waterproofing" &&
      categoryItems[0].category === "Waterproofing"
  );

  const actorId = randomUUID();
  const active = await createAdminService(
    payload({
      title: `${prefix} Active Kitchen`,
      slug: `${prefix}-active`,
      sortOrder: 10,
    }),
    actorId,
  );
  createdServiceIds.push(active.id);

  const inactive = await createAdminService(
    payload({
      title: `${prefix} Inactive Kitchen`,
      slug: `${prefix}-inactive`,
      category: "Home Renovation",
      sortOrder: 11,
      isActive: false,
    }),
    actorId,
  );
  createdServiceIds.push(inactive.id);

  const search = await request(`/api/public/services?search=${encodeURIComponent(prefix)}`);
  const searchItems = (search.body.data as { items: Array<Record<string, unknown>> }).items;
  check(
    "search returns only scoped active test record and hides inactive",
    search.status === 200 &&
      searchItems.length === 1 &&
      searchItems[0].slug === active.slug &&
      searchItems.every((item) => !("isActive" in item) && !("enquiryCount" in item))
  );

  const scopedCategory = await request(
    `/api/public/services?search=${encodeURIComponent(prefix)}&category=Home%20Renovation`
  );
  check(
    "combined search and category filter excludes active non-matching category",
    scopedCategory.status === 200 &&
      (scopedCategory.body.data as { items: unknown[] }).items.length === 0
  );

  const bySlug = await request(`/api/public/services/${active.slug}`);
  check(
    "GET /api/public/services/[slug] returns 200 no-store with public-only fields",
    bySlug.status === 200 &&
      bySlug.headers.get("cache-control") === "no-store" &&
      (bySlug.body.data as Record<string, unknown>).slug === active.slug
  );
  assertPublicShape(bySlug.body.data as Record<string, unknown>);
  check(
    "null imageUrl serializes to browser-accessible fallback with alt text",
    ((bySlug.body.data as { image: { src: string; alt: string } }).image.src ===
      SERVICE_FALLBACK_IMAGE) &&
      (bySlug.body.data as { image: { alt: string } }).image.alt === active.title
  );

  const inactiveBySlug = await request(`/api/public/services/${inactive.slug}`);
  check(
    "inactive service by slug returns 404 SERVICE_NOT_FOUND",
    inactiveBySlug.status === 404 &&
      inactiveBySlug.body.success === false &&
      inactiveBySlug.body.code === "SERVICE_NOT_FOUND" &&
      inactiveBySlug.headers.get("cache-control") === "no-store"
  );

  check(
    "invalid slug returns 400 and missing slug returns 404",
    (await request("/api/public/services/INVALID_Slug")).status === 400 &&
      (await request(`/api/public/services/${prefix}-missing`)).status === 404
  );

  const firstPage = await request("/api/public/services?pageSize=2&page=1");
  const secondPage = await request("/api/public/services?pageSize=2&page=2");
  const firstData = firstPage.body.data as {
    items: Array<Record<string, unknown>>;
    pagination: Record<string, unknown>;
  };
  const secondData = secondPage.body.data as {
    items: Array<Record<string, unknown>>;
    pagination: Record<string, unknown>;
  };
  const firstIds = firstData.items.map((item) => String(item.id));
  const secondIds = secondData.items.map((item) => String(item.id));
  check(
    "pagination returns stable non-overlapping pages and metadata",
    firstPage.status === 200 &&
      secondPage.status === 200 &&
      firstData.items.length === 2 &&
      secondData.items.length === 2 &&
      firstData.pagination.total === 6 &&
      firstData.pagination.totalPages === 3 &&
      firstData.pagination.hasPreviousPage === false &&
      firstData.pagination.hasNextPage === true &&
      secondData.pagination.hasPreviousPage === true &&
      firstIds.every((id) => !secondIds.includes(id))
  );

  const desc = await request(
    "/api/public/services?sortBy=sortOrder&sortDir=desc&pageSize=20"
  );
  const descItems = (desc.body.data as { items: Array<Record<string, unknown>> }).items;
  const dbRows = await prisma.service.findMany({
    select: { id: true, sortOrder: true, title: true },
  });
  const rowById = new Map(dbRows.map((row) => [row.id, row]));
  check(
    "descending sortOrder sorting is stable with title tie-breaker",
    desc.status === 200 &&
      descItems.every((item, index) => {
        if (index === 0) return true;
        const previous = rowById.get(String(descItems[index - 1].id));
        const current = rowById.get(String(item.id));
        return (
          previous !== undefined &&
          current !== undefined &&
          (previous.sortOrder > current.sortOrder ||
            (previous.sortOrder === current.sortOrder &&
              previous.title.localeCompare(current.title) <= 0))
        );
      })
  );

  const titleSorted = await request(
    "/api/public/services?sortBy=title&sortDir=asc&pageSize=20"
  );
  const titleItems = (titleSorted.body.data as { items: Array<Record<string, unknown>> }).items;
  check(
    "title sorting is ascending and stable",
    titleSorted.status === 200 &&
      titleItems.every((item, index) =>
        index === 0
          ? true
          : (titleItems[index - 1].title as string).localeCompare(item.title as string) <= 0
      )
  );

  const canonicalAfter = (
    await prisma.service.findMany({
      where: {
        slug: {
          in: [
            "home-renovation",
            "bathroom-renovation",
            "kitchen-renovation",
            "waterproofing",
            "full-house-renovation",
          ],
        },
      },
      select: { id: true, slug: true },
    })
  ).map((row) => `${row.id}:${row.slug}`);
  check(
    "five canonical seeded services remain untouched",
    canonicalAfter.length === 5 &&
      canonicalAfter.sort().join(",") === canonicalBefore.sort().join(",")
  );

  } catch (error) {
    testFailed = true;
    testError = error;
  }

  try {
    cleanupCount = await cleanup();
  } catch (error) {
    cleanupError = error;
  }

  try {
    const afterFingerprints = await captureFingerprints();
    assert.deepEqual(afterFingerprints, beforeFingerprints);
  } catch (error) {
    fingerprintError = error;
  }

  console.log(`CLEANUP: deleted services=${cleanupCount}`);
  console.log(
    fingerprintError
      ? "FINGERPRINTS: MISMATCH"
      : "FINGERPRINTS: exact match across all 12 tracked tables",
  );

  if (testFailed) throw testError;
  if (cleanupError !== undefined) throw cleanupError;
  if (fingerprintError !== undefined) throw fingerprintError;

  console.log(
    `SUMMARY: ${passedChecks} checks passed for public services API (${prefix}).`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
