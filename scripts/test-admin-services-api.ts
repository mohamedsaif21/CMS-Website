import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { assertLocalTestDatabase, assertTestBaseUrlNotProduction } from "@/lib/db-guard";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3000";
const runId = randomUUID().slice(0, 8);
const prefix = `api-test-${runId}`;
const createdServiceIds: string[] = [];
const createdEnquiryIds: string[] = [];
let tempUserId: string | null = null;

function check(message: string, condition: boolean): void {
  assert.ok(condition, message);
  console.log(`PASS: ${message}`);
}

function cookieHeader(cookies: Map<string, string>): string {
  return Array.from(cookies.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
}

function captureCookies(response: Response, cookies: Map<string, string>): void {
  for (const entry of response.headers.getSetCookie()) {
    const pair = entry.split(";")[0];
    const separator = pair.indexOf("=");
    if (separator > 0) {
      cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }
}

async function login(email: string, password: string): Promise<string> {
  const cookies = new Map<string, string>();
  const csrfResponse = await fetch(`${BASE}/api/auth/csrf`, {
    headers: { cookie: cookieHeader(cookies) },
  });
  assert.equal(csrfResponse.status, 200, "CSRF endpoint failed");
  captureCookies(csrfResponse, cookies);

  const { csrfToken } = (await csrfResponse.json()) as { csrfToken: string };
  assert.ok(csrfToken, "CSRF token missing");

  const callbackResponse = await fetch(
    `${BASE}/api/auth/callback/credentials`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        cookie: cookieHeader(cookies),
      },
      body: new URLSearchParams({
        csrfToken,
        email,
        password,
        callbackUrl: `${BASE}/admin`,
        json: "true",
      }),
      redirect: "manual",
    }
  );
  captureCookies(callbackResponse, cookies);

  if (
    !cookies.has("next-auth.session-token") &&
    !cookies.has("__Secure-next-auth.session-token")
  ) {
    const responseBody = await callbackResponse.text();
    throw new Error(
      `Authentication did not produce a session cookie: status=${callbackResponse.status}, cookies=${Array.from(cookies.keys()).join(",")}, body=${responseBody.slice(0, 300)}`
    );
  }

  return cookieHeader(cookies);
}

async function request(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: string;
  } = {}
): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
  const response = await fetch(`${BASE}${path}`, {
    method: options.method ?? "GET",
    headers: {
      ...(options.cookie ? { cookie: options.cookie } : {}),
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    ...(options.body !== undefined ? { body: options.body } : {}),
  });

  const text = await response.text();
  let json: Record<string, unknown>;

  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error(`Non-JSON response (${response.status}) for ${path}: ${text.slice(0, 200)}`);
  }

  return { status: response.status, body: json, headers: response.headers };
}

function validCreatePayload(overrides: Record<string, unknown> = {}) {
  return {
    title: `${prefix} Kitchen Studio`,
    category: "Kitchen Renovation",
    shortDescription: "Practical kitchens designed around everyday cooking.",
    fullDescription: "Complete kitchen renovation including cabinetry and countertops.",
    badgeLabel: "Popular",
    serviceInfo: [{ iconKey: "home", label: "Layout" }],
    deliverables: ["Layout plan", "Installation"],
    imageUrl: "https://example.com/kitchen.jpg",
    altText: "Renovated kitchen",
    imagePublicId: "services/kitchen",
    sortOrder: 10,
    isActive: true,
    ...overrides,
  };
}

async function cleanup(): Promise<void> {
  if (createdEnquiryIds.length > 0) {
    await prisma.enquiry.deleteMany({
      where: {
        id: { in: createdEnquiryIds },
        message: { contains: prefix },
      },
    });
  }
  if (createdServiceIds.length > 0) {
    await prisma.service.deleteMany({
      where: {
        id: { in: createdServiceIds },
        slug: { startsWith: prefix },
      },
    });
  }
  if (tempUserId) {
    await prisma.user.deleteMany({
      where: { id: tempUserId, email: { startsWith: prefix } },
    });
  }
}

async function main(): Promise<void> {
  assertLocalTestDatabase();
  assertTestBaseUrlNotProduction();

  const adminEmail = process.env.ADMIN_EMAIL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  assert.ok(adminEmail && adminPassword, "Admin credentials are not configured");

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
    check("five canonical seeded services exist before endpoint tests", canonicalBefore.length === 5);

    const probeId = randomUUID();
    const unauthGet = await request("/api/admin/services");
    check(
      "unauthenticated GET returns 401 no-store",
      unauthGet.status === 401 &&
        unauthGet.body.success === false &&
        unauthGet.body.message === "Authentication required" &&
        unauthGet.headers.get("cache-control") === "no-store"
    );
    check(
      "unauthenticated POST/PATCH/DELETE return 401",
      (
        await request("/api/admin/services", {
          method: "POST",
          body: JSON.stringify(validCreatePayload()),
        })
      ).status === 401 &&
        (
          await request(`/api/admin/services/${probeId}`, {
            method: "PATCH",
            body: JSON.stringify({ title: "Nope" }),
          })
        ).status === 401 &&
        (await request(`/api/admin/services/${probeId}`, { method: "DELETE" })).status === 401
    );

    const tempPassword = `Tmp-${randomUUID()}`;
    const tempUser = await prisma.user.create({
      data: {
        name: "Temporary API Test Admin",
        email: `${prefix}@kavis-test.local`,
        passwordHash: await hashPassword(tempPassword),
        isActive: true,
      },
      select: { id: true, email: true },
    });
    tempUserId = tempUser.id;
    const inactiveCookie = await login(tempUser.email, tempPassword);
    await prisma.user.update({
      where: { id: tempUser.id },
      data: { isActive: false },
    });
    const forbidden = await request("/api/admin/services", {
      cookie: inactiveCookie,
    });
    check(
      "inactive admin session returns 403 Access denied",
      forbidden.status === 403 &&
        forbidden.body.success === false &&
        forbidden.body.message === "Access denied" &&
        forbidden.headers.get("cache-control") === "no-store"
    );

    const cookie = await login(adminEmail, adminPassword);
    const me = await request("/api/admin/me", { cookie });
    check("valid admin login reaches authenticated session", me.status === 200);

    const list = await request("/api/admin/services?sortBy=sortOrder&pageSize=50", {
      cookie,
    });
    check(
      "GET /api/admin/services returns 200 envelope with no-store",
      list.status === 200 &&
        list.body.success === true &&
        list.headers.get("cache-control") === "no-store" &&
        Array.isArray((list.body.data as { items: unknown[] }).items) &&
        (list.body.data as { pagination: { total: number } }).pagination.total >= 5
    );
    check(
      "GET list includes serialized internal metadata",
      (list.body.data as { items: Array<Record<string, unknown>> }).items.every(
        (item) =>
          "isActive" in item &&
          "sortOrder" in item &&
          "imagePublicId" in item &&
          "createdAt" in item &&
          "updatedAt" in item &&
          "enquiryCount" in item &&
          "fullDescription" in item
      )
    );
    check(
      "GET rejects invalid query parameters with 400",
      (await request("/api/admin/services?page=0", { cookie })).status === 400 &&
        (
          await request("/api/admin/services?page=1&page=2", { cookie })
        ).status === 400 &&
        (await request("/api/admin/services?unknown=1", { cookie })).status === 400
    );

    check(
      "POST malformed JSON and empty body return 400 INVALID_JSON",
      (
        await request("/api/admin/services", {
          method: "POST",
          cookie,
          body: "{bad json",
        })
      ).status === 400 &&
        (
          await request("/api/admin/services", {
            method: "POST",
            cookie,
            body: "",
          })
        ).status === 400 &&
        (
          await request("/api/admin/services", {
            method: "POST",
            cookie,
            body: "{bad json",
          })
        ).body.code === "INVALID_JSON"
    );
    const invalidPayload = await request("/api/admin/services", {
      method: "POST",
      cookie,
      body: JSON.stringify({
        ...validCreatePayload(),
        category: "Unknown Category",
        slug: "INVALID_SLUG",
        unexpected: true,
      }),
    });
    check(
      "POST invalid payload returns 400 VALIDATION_ERROR with issues",
      invalidPayload.status === 400 &&
        invalidPayload.body.code === "VALIDATION_ERROR" &&
        Array.isArray(invalidPayload.body.errors)
    );

    const explicitSlug = `${prefix}-explicit`;
    const createdResponse = await request("/api/admin/services", {
      method: "POST",
      cookie,
      body: JSON.stringify(validCreatePayload({ slug: explicitSlug })),
    });
    const created = createdResponse.body.data as Record<string, unknown>;
    if (typeof created.id === "string") createdServiceIds.push(created.id);
    check(
      "POST valid payload returns 201 with serialized admin service",
      createdResponse.status === 201 &&
        createdResponse.headers.get("cache-control") === "no-store" &&
        created.slug === explicitSlug &&
        created.enquiryCount === 0 &&
        created.fullDescription === validCreatePayload().fullDescription
    );

    const duplicateSlug = await request("/api/admin/services", {
      method: "POST",
      cookie,
      body: JSON.stringify(validCreatePayload({ slug: explicitSlug })),
    });
    check(
      "POST duplicate slug returns 409 SLUG_CONFLICT",
      duplicateSlug.status === 409 &&
        duplicateSlug.body.code === "SLUG_CONFLICT"
    );

    const autoResponse = await request("/api/admin/services", {
      method: "POST",
      cookie,
      body: JSON.stringify(validCreatePayload({ slug: undefined })),
    });
    const autoCreated = autoResponse.body.data as Record<string, unknown>;
    if (typeof autoCreated.id === "string") createdServiceIds.push(autoCreated.id);
    check(
      "POST auto-generates unique slug with 201",
      autoResponse.status === 201 &&
        typeof autoCreated.slug === "string" &&
        autoCreated.slug.startsWith(prefix) &&
        autoCreated.slug !== explicitSlug
    );

    const byId = await request(`/api/admin/services/${created.id}`, { cookie });
    check(
      "GET /api/admin/services/[id] returns 200",
      byId.status === 200 &&
        byId.headers.get("cache-control") === "no-store" &&
        (byId.body.data as Record<string, unknown>).id === created.id
    );
    check(
      "GET with invalid UUID returns 400",
      (await request("/api/admin/services/not-a-uuid", { cookie })).status === 400
    );
    check(
      "GET with unknown UUID returns 404 SERVICE_NOT_FOUND",
      (
        await request(`/api/admin/services/${randomUUID()}`, { cookie })
      ).status === 404 &&
        (
          await request(`/api/admin/services/${randomUUID()}`, { cookie })
        ).body.code === "SERVICE_NOT_FOUND"
    );

    const patched = await request(`/api/admin/services/${created.id}`, {
      method: "PATCH",
      cookie,
      body: JSON.stringify({
        title: `${prefix} Kitchen Studio Updated`,
        badgeLabel: null,
        deliverables: ["Updated deliverable"],
      }),
    });
    check(
      "PATCH applies partial update and preserves immutable slug",
      patched.status === 200 &&
        (patched.body.data as Record<string, unknown>).slug === explicitSlug &&
        (patched.body.data as Record<string, unknown>).title ===
          `${prefix} Kitchen Studio Updated` &&
        (patched.body.data as Record<string, unknown>).badgeLabel === "" &&
        (
          (patched.body.data as Record<string, unknown>).deliverables as string[]
        ).length === 1
    );
    check(
      "PATCH rejects malformed JSON, empty body, and slug overrides with 400",
      (
        await request(`/api/admin/services/${created.id}`, {
          method: "PATCH",
          cookie,
          body: "[invalid",
        })
      ).status === 400 &&
        (
          await request(`/api/admin/services/${created.id}`, {
            method: "PATCH",
            cookie,
            body: JSON.stringify({}),
          })
        ).status === 400 &&
        (
          await request(`/api/admin/services/${created.id}`, {
            method: "PATCH",
            cookie,
            body: JSON.stringify({ slug: "changed-slug" }),
          })
        ).status === 400
    );
    check(
      "PATCH unknown id returns 404",
      (
        await request(`/api/admin/services/${randomUUID()}`, {
          method: "PATCH",
          cookie,
          body: JSON.stringify({ title: "Missing Service" }),
        })
      ).status === 404
    );

    const enquiry = await prisma.enquiry.create({
      data: {
        name: "API Test Client",
        phone: "0000000000",
        message: `${prefix} enquiry deletion guard.`,
        serviceId: String(created.id),
      },
    });
    createdEnquiryIds.push(enquiry.id);
    const blockedDelete = await request(`/api/admin/services/${created.id}`, {
      method: "DELETE",
      cookie,
    });
    check(
      "DELETE service with enquiries returns 409 SERVICE_HAS_ENQUIRIES",
      blockedDelete.status === 409 &&
        blockedDelete.body.code === "SERVICE_HAS_ENQUIRIES"
    );

    await prisma.enquiry.deleteMany({
      where: { id: { in: createdEnquiryIds.splice(0) } },
    });
    const deleted = await request(`/api/admin/services/${created.id}`, {
      method: "DELETE",
      cookie,
    });
    createdServiceIds.splice(createdServiceIds.indexOf(String(created.id)), 1);
    check(
      "DELETE succeeds once enquiries are removed",
      deleted.status === 200 &&
        deleted.headers.get("cache-control") === "no-store" &&
        (deleted.body.data as Record<string, unknown>).deleted === true
    );
    check(
      "DELETE unknown id returns 404",
      (
        await request(`/api/admin/services/${created.id}`, {
          method: "DELETE",
          cookie,
        })
      ).status === 404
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

    console.log(`\nPASS: All protected admin services API tests completed (${prefix}).`);
  } finally {
    await cleanup();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
