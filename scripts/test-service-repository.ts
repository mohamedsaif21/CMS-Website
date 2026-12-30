import "dotenv/config";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { assertLocalTestDatabase, assertTestBaseUrlNotProduction } from "@/lib/db-guard";
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/db";
import {
  captureTableFingerprints,
  type Fingerprint,
} from "./db-test-harness";
import { SERVICE_CTA_LABEL } from "../src/lib/services/constants";
import {
  InvalidStoredServiceDataError,
  ServiceHasEnquiriesError,
  ServiceNotFoundError,
  ServiceSlugConflictError,
  ServiceValidationError,
} from "../src/lib/services/errors";
import {
  createAdminService,
  deleteAdminService,
  generateServiceSlug,
  getAdminServiceById,
  getPublicServiceBySlug,
  listAdminServices,
  listPublicServices,
  updateAdminService,
} from "../src/lib/services/repository";
import {
  deriveShortDescription,
  SERVICE_FALLBACK_IMAGE,
  toAdminService,
  toPublicService,
  type ServiceRecord,
} from "../src/lib/services/serializer";
import {
  parseAdminServiceQuery,
  parsePublicServiceQuery,
  type CreateServiceInput,
} from "../src/validations/service";

const runId = randomUUID().slice(0, 8);
const prefix = `repo-test-${runId}`;
const createdServiceIds: string[] = [];
const createdEnquiryIds: string[] = [];
const actorUserId = randomUUID();

function record(overrides: Partial<ServiceRecord> = {}): ServiceRecord {
  return {
    id: randomUUID(),
    title: "Kitchen Renovation",
    slug: `${prefix}-kitchen`,
    category: "Kitchen Renovation",
    shortDescription: "Modern kitchen design.",
    description: "Modern kitchen design.",
    badgeLabel: null,
    serviceInfo: null,
    deliverables: null,
    imageUrl: null,
    altText: null,
    imagePublicId: "folder/public-id",
    sortOrder: 1,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function input(overrides: Partial<CreateServiceInput> = {}): CreateServiceInput {
  return {
    title: `${prefix} Kitchen Renovation`,
    category: "Kitchen Renovation",
    shortDescription: "Custom kitchens built for daily life.",
    fullDescription: "Complete kitchen renovations with cabinetry and lighting.",
    badgeLabel: "Popular",
    serviceInfo: [{ iconKey: "home", label: "Design" }],
    deliverables: ["3D concept", "Installation"],
    altText: "Renovated kitchen",
    imagePublicId: null,
    sortOrder: 10,
    isActive: true,
    ...overrides,
  };
}

let passedChecks = 0;

function pass(message: string): void {
  passedChecks += 1;
  console.log(`PASS: ${message}`);
}

function check(message: string, condition: boolean): void {
  assert.ok(condition, message);
  pass(message);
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
}

async function captureFingerprints(): Promise<Fingerprint> {
  return prisma.$transaction(
    async (tx) => captureTableFingerprints(tx),
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

async function cleanup(): Promise<{ enquiries: number; services: number }> {
  const deletedEnquiries = await prisma.enquiry.deleteMany({
    where: {
      OR: [
        { id: { in: createdEnquiryIds } },
        { message: { contains: prefix } },
      ],
    },
  });
  const deletedServices = await prisma.service.deleteMany({
    where: {
      OR: [
        { id: { in: createdServiceIds } },
        { slug: { startsWith: prefix } },
      ],
    },
  });
  return {
    enquiries: deletedEnquiries.count,
    services: deletedServices.count,
  };
}

async function main(): Promise<void> {
  await verifyTestEnvironment();
  const beforeFingerprints = await captureFingerprints();
  assert.equal(
    await prisma.service.count({ where: { slug: { startsWith: prefix } } }),
    0,
  );
  assert.equal(
    await prisma.enquiry.count({ where: { message: { contains: prefix } } }),
    0,
  );

  let testFailed = false;
  let testError: unknown;
  let cleanupError: unknown;
  let fingerprintError: unknown;
  let cleanupCounts = { enquiries: 0, services: 0 };

  try {
    check(
      "verified fallback image exists on disk",
      existsSync(
        path.join(process.cwd(), "public", SERVICE_FALLBACK_IMAGE.replace(/^\//, ""))
      )
    );

    check(
      "slug generator normalizes titles",
      generateServiceSlug("  Modern Kitchen & Bath!  ") === "modern-kitchen-bath"
    );
    check(
      "slug generator handles short titles",
      /^service-[a-f0-9]{8}$/.test(generateServiceSlug("A!"))
    );

    const publicSerialized = toPublicService(record());
    check(
      "public serializer maps description to fullDescription",
      publicSerialized.fullDescription === "Modern kitchen design."
    );
    check(
      "public serializer normalizes nullable arrays and JSON",
      Array.isArray(publicSerialized.serviceInfo) &&
        publicSerialized.serviceInfo.length === 0 &&
        Array.isArray(publicSerialized.deliverables) &&
        publicSerialized.deliverables.length === 0
    );
    check(
      "public serializer uses constant CTA label",
      publicSerialized.ctaLabel === SERVICE_CTA_LABEL
    );
    check(
      "public serializer excludes internal metadata",
      !("isActive" in publicSerialized) &&
        !("sortOrder" in publicSerialized) &&
        !("imagePublicId" in publicSerialized) &&
        !("createdAt" in publicSerialized) &&
        !("updatedAt" in publicSerialized) &&
        !("enquiryCount" in publicSerialized)
    );
    check(
      "admin serializer includes internal metadata",
      toAdminService(record(), 3).enquiryCount === 3 &&
        toAdminService(record(), 3).imagePublicId === "folder/public-id"
    );
    check(
      "short description derives from first sentence",
      deriveShortDescription("First sentence. Second sentence.") === "First sentence"
    );

    const fallbackImage = toPublicService(
      record({ imageUrl: "javascript:alert(1)", altText: "" })
    ).image;
    check(
      "invalid image URL falls back to verified asset",
      fallbackImage.src === SERVICE_FALLBACK_IMAGE &&
        fallbackImage.alt === "Kitchen Renovation"
    );
    check(
      "valid image URL serializes unchanged",
      toPublicService(record({ imageUrl: "/images/custom.jpg" })).image.src ===
        "/images/custom.jpg"
    );

    assert.throws(
      () => toPublicService(record({ category: "Unknown" })),
      InvalidStoredServiceDataError
    );
    assert.throws(
      () => toPublicService(record({ serviceInfo: [{ iconKey: "bad", label: "X" }] })),
      InvalidStoredServiceDataError
    );
    assert.throws(
      () => toPublicService(record({ deliverables: [""] })),
      InvalidStoredServiceDataError
    );
    pass("corrupt stored category, serviceInfo, and deliverables throw typed errors");

    const explicitSlug = `${prefix}-explicit`;
    const created = await createAdminService(
      input({ slug: explicitSlug, sortOrder: 1, title: `${prefix} Alpha` }),
      actorUserId
    );
    createdServiceIds.push(created.id);
    check(
      "create returns serialized admin service",
      created.slug === explicitSlug &&
        created.fullDescription === input().fullDescription &&
        created.enquiryCount === 0
    );

    await assert.rejects(
      () => createAdminService(input({ slug: explicitSlug }), actorUserId),
      ServiceSlugConflictError
    );
    pass("explicit duplicate slug throws typed conflict");

    const autoCreated = await createAdminService(
      input({ title: `${prefix} Concurrent`, sortOrder: 2 }),
      actorUserId
    );
    createdServiceIds.push(autoCreated.id);
    check(
      "auto slug generator uses normalized title",
      autoCreated.slug === `${prefix}-concurrent`
    );

    const concurrentResults = await Promise.allSettled(
      [1, 2, 3].map(() =>
        createAdminService(input({ title: `${prefix} Concurrent` }), actorUserId)
      )
    );
    for (const result of concurrentResults) {
      if (result.status === "fulfilled") {
        createdServiceIds.push(result.value.id);
      }
    }
    const createdConcurrent = concurrentResults
      .filter(
        (result): result is PromiseFulfilledResult<Awaited<ReturnType<typeof createAdminService>>> =>
          result.status === "fulfilled"
      )
      .map((result) => result.value.slug);
    check(
      "concurrent auto-slug creation never duplicates slugs",
      concurrentResults.every((result) => result.status === "fulfilled") &&
        new Set([autoCreated.slug, ...createdConcurrent]).size ===
          1 + createdConcurrent.length
    );

    const inactive = await createAdminService(
      input({
        title: `${prefix} Inactive`,
        category: "Home Renovation",
        isActive: false,
        sortOrder: 3,
      }),
      actorUserId
    );
    createdServiceIds.push(inactive.id);

    const fetched = await getAdminServiceById(created.id);
    check("admin get by id returns service", fetched.id === created.id);
    await assert.rejects(
      () => getAdminServiceById(randomUUID()),
      ServiceNotFoundError
    );
    pass("admin get by id throws not found for unknown id");

    const adminList = await listAdminServices(
      parseAdminServiceQuery(
        new URLSearchParams({ search: prefix, sortBy: "sortOrder" })
      )
    );
    check(
      "admin list includes inactive and paginates",
      adminList.pagination.total >= 6 &&
        adminList.items.every((item) => item.slug.startsWith(prefix)) &&
        adminList.items.some((item) => item.isActive === false)
    );

    const searched = await listAdminServices(
      parseAdminServiceQuery(new URLSearchParams({ search: `${prefix} Alpha` }))
    );
    check(
      "admin search matches title",
      searched.items.length === 1 && searched.items[0].id === created.id
    );

    const categoryFiltered = await listAdminServices(
      parseAdminServiceQuery(
        new URLSearchParams({ search: prefix, category: "Home Renovation" })
      )
    );
    check(
      "admin category filter returns only matching category",
      categoryFiltered.items.length === 1 &&
        categoryFiltered.items.every((item) => item.category === "Home Renovation")
    );

    const paged = await listAdminServices(
      parseAdminServiceQuery(
        new URLSearchParams({ search: prefix, pageSize: "2", page: "2" })
      )
    );
    check(
      "admin pagination metadata is consistent",
      paged.items.length === 2 &&
        paged.pagination.page === 2 &&
        paged.pagination.pageSize === 2 &&
        paged.pagination.hasPreviousPage &&
        paged.pagination.total >= 5
    );

    const updated = await updateAdminService(created.id, {
      title: `${prefix} Alpha Updated`,
      badgeLabel: null,
      deliverables: ["Revised deliverable"],
      sortOrder: 0,
    }, actorUserId);
    check(
      "partial update applies changes and preserves immutable slug",
      updated.title === `${prefix} Alpha Updated` &&
        updated.slug === explicitSlug &&
        updated.badgeLabel === "" &&
        updated.deliverables.length === 1 &&
        updated.sortOrder === 0
    );
    await assert.rejects(
      () => updateAdminService(randomUUID(), { title: "Missing" }, actorUserId),
      ServiceNotFoundError
    );
    pass("update throws not found for unknown id");

    const enquiry = await prisma.enquiry.create({
      data: {
        name: "Test Client",
        phone: "0000000000",
        message: `${prefix} repository deletion guard test.`,
        serviceId: created.id,
      },
    });
    createdEnquiryIds.push(enquiry.id);
    await assert.rejects(
      () => deleteAdminService(created.id),
      ServiceHasEnquiriesError
    );
    pass("deletion blocked when enquiries exist");

    const publicList = await listPublicServices(
      parsePublicServiceQuery(new URLSearchParams({ search: prefix }))
    );
    check(
      "public list excludes inactive services and internal metadata",
      publicList.items.length > 0 &&
        publicList.items.every(
          (item) =>
            !item.slug.startsWith(prefix) ||
            !("isActive" in item || "enquiryCount" in item)
        ) &&
        !publicList.items.some((item) => item.slug === inactive.slug)
    );
    const publicRows = await prisma.service.findMany({
      where: { id: { in: publicList.items.map((item) => item.id) } },
      select: { id: true, sortOrder: true, title: true },
    });
    const publicRowById = new Map(publicRows.map((item) => [item.id, item]));
    check(
      "public sorted list respects sortOrder then title",
      publicList.items.every((item, index) => {
        if (index === 0) return true;
        const previous = publicRowById.get(publicList.items[index - 1].id);
        const current = publicRowById.get(item.id);
        return (
          previous !== undefined &&
          current !== undefined &&
          (previous.sortOrder < current.sortOrder ||
            (previous.sortOrder === current.sortOrder &&
              previous.title.localeCompare(current.title) <= 0))
        );
      })
    );

    await assert.rejects(
      () =>
        listPublicServices({
          ...parsePublicServiceQuery(new URLSearchParams()),
          sortBy: "createdAt" as "sortOrder",
        }),
      ServiceValidationError
    );
    pass("repository rejects unsupported public sort field");

    const publicBySlug = await getPublicServiceBySlug(explicitSlug);
    check(
      "public get by slug returns active service",
      publicBySlug.slug === explicitSlug && !("isActive" in publicBySlug)
    );
    await assert.rejects(
      () => getPublicServiceBySlug(inactive.slug),
      ServiceNotFoundError
    );
    pass("public get by slug hides inactive services");

    await prisma.enquiry.deleteMany({
      where: { id: { in: createdEnquiryIds.splice(0) } },
    });
    const deleted = await deleteAdminService(created.id);
    createdServiceIds.splice(createdServiceIds.indexOf(created.id), 1);
    check(
      "deletion succeeds once enquiries are removed",
      deleted.deleted === true && deleted.id === created.id
    );
    await assert.rejects(
      () => deleteAdminService(created.id),
      ServiceNotFoundError
    );
    pass("deleting unknown service throws not found");
  } catch (error) {
    testFailed = true;
    testError = error;
  }

  try {
    cleanupCounts = await cleanup();
  } catch (error) {
    cleanupError = error;
  }

  try {
    const afterFingerprints = await captureFingerprints();
    assert.deepEqual(afterFingerprints, beforeFingerprints);
  } catch (error) {
    fingerprintError = error;
  }

  console.log(
    `CLEANUP: deleted enquiries=${cleanupCounts.enquiries}, services=${cleanupCounts.services}`,
  );
  console.log(
    fingerprintError
      ? "FINGERPRINTS: MISMATCH"
      : "FINGERPRINTS: exact match across all 12 tracked tables",
  );

  if (testFailed) throw testError;
  if (cleanupError !== undefined) throw cleanupError;
  if (fingerprintError !== undefined) throw fingerprintError;

  console.log(
    `SUMMARY: ${passedChecks} checks passed for service repository (${prefix}).`,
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
