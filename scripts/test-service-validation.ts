import assert from "node:assert/strict";
import type { ServiceItem } from "../src/components/website/types/cms";
import {
  SERVICE_CATEGORIES,
  SERVICE_CTA_LABEL,
  SERVICE_INFO_ICONS,
  SERVICE_LIMITS,
} from "../src/lib/services/constants";
import type { PublicService } from "../src/lib/services/types";
import {
  adminServiceQuerySchema,
  createServiceSchema,
  deliverablesSchema,
  parseAdminServiceQuery,
  parsePublicServiceQuery,
  publicServiceQuerySchema,
  serviceCategorySchema,
  serviceIdParamSchema,
  storedServiceImageUrlSchema,
  serviceInfoIconSchema,
  serviceInfoItemSchema,
  serviceInfoSchema,
  serviceSlugParamSchema,
  serviceSlugSchema,
  toValidationIssues,
  updateServiceSchema,
} from "../src/validations/service";

let passed = 0;

function test(name: string, run: () => void) {
  run();
  passed++;
  console.log(`PASS: ${name}`);
}

const VALID_CREATE = {
  title: "Home Renovation",
  slug: "home-renovation",
  category: "Home Renovation",
  shortDescription: "Update living rooms and layouts.",
  fullDescription: "Our Home Renovation service improves the rooms you use most.",
  badgeLabel: "Living & Layout",
  altText: "Renovated living room",
  imagePublicId: "services/home",
  serviceInfo: [
    { iconKey: "home", label: "Living Spaces" },
    { iconKey: "layers", label: "Floors & Walls" },
  ],
  deliverables: ["Layout updates", "Flooring renewal"],
  sortOrder: 1,
  isActive: true,
};

function rejects(schema: { safeParse: (input: unknown) => { success: boolean } }, input: unknown) {
  assert.equal(schema.safeParse(input).success, false);
}

test("canonical categories and icon keys match frontend definitions", () => {
  assert.deepEqual([...SERVICE_CATEGORIES], [
    "Home Renovation",
    "Bathroom Renovation",
    "Kitchen Renovation",
    "Waterproofing",
    "Full House Renovation",
  ]);
  assert.deepEqual([...SERVICE_INFO_ICONS], [
    "home",
    "layers",
    "shield",
    "wrench",
    "droplets",
    "ruler",
    "calendar",
  ]);
  assert.equal(serviceCategorySchema.parse("Waterproofing"), "Waterproofing");
  assert.equal(serviceInfoIconSchema.parse("droplets"), "droplets");
  rejects(serviceCategorySchema, "Roofing");
  rejects(serviceInfoIconSchema, "star");
});

test("valid create payload parses and applies defaults", () => {
  const full = createServiceSchema.parse(VALID_CREATE);
  assert.equal(full.title, "Home Renovation");
  assert.equal(full.slug, "home-renovation");
  assert.equal(full.sortOrder, 1);
  assert.equal(full.isActive, true);

  const minimal = createServiceSchema.parse({
    title: "  Waterproofing  ",
    category: "Waterproofing",
    shortDescription: "  Protect roofs and walls. ",
    fullDescription: "  Water damage weakens structures. ",
  });
  assert.equal(minimal.title, "Waterproofing");
  assert.equal(minimal.shortDescription, "Protect roofs and walls.");
  assert.equal(minimal.fullDescription, "Water damage weakens structures.");
  assert.equal(minimal.slug, undefined);
  assert.equal(minimal.sortOrder, 0);
  assert.equal(minimal.isActive, true);
  assert.equal("imageUrl" in (minimal as Record<string, unknown>), false);
});

test("create enforces field lengths and trimming", () => {
  const title = "a".repeat(SERVICE_LIMITS.titleMin);
  const maxTitle = "a".repeat(SERVICE_LIMITS.titleMax);
  assert.equal(createServiceSchema.parse({ ...VALID_CREATE, title }).title, title);
  assert.equal(createServiceSchema.parse({ ...VALID_CREATE, title: maxTitle }).title.length, 120);
  rejects(createServiceSchema, { ...VALID_CREATE, title: "a" });
  rejects(createServiceSchema, { ...VALID_CREATE, title: "a".repeat(121) });
  rejects(createServiceSchema, { ...VALID_CREATE, title: "   " });

  assert.equal(
    createServiceSchema.parse({
      ...VALID_CREATE,
      shortDescription: "a".repeat(240),
      fullDescription: "b".repeat(4000),
    }).shortDescription.length,
    240
  );
  rejects(createServiceSchema, { ...VALID_CREATE, shortDescription: "" });
  rejects(createServiceSchema, { ...VALID_CREATE, shortDescription: "a".repeat(241) });
  rejects(createServiceSchema, { ...VALID_CREATE, fullDescription: "" });
  rejects(createServiceSchema, { ...VALID_CREATE, fullDescription: "b".repeat(4001) });
  rejects(createServiceSchema, { ...VALID_CREATE, badgeLabel: "x".repeat(41) });
  rejects(createServiceSchema, { ...VALID_CREATE, altText: "x".repeat(201) });
  rejects(createServiceSchema, { ...VALID_CREATE, imagePublicId: "x".repeat(256) });
});

test("slug schema enforces canonical format", () => {
  assert.equal(serviceSlugSchema.parse("full-house-renovation"), "full-house-renovation");
  assert.equal(serviceSlugSchema.parse("ab1"), "ab1");
  assert.equal(serviceSlugSchema.parse("a".repeat(80)).length, 80);
  rejects(serviceSlugSchema, "ab");
  rejects(serviceSlugSchema, "a".repeat(81));
  rejects(serviceSlugSchema, "Home-Renovation");
  rejects(serviceSlugSchema, "home_renovation");
  rejects(serviceSlugSchema, "-home");
  rejects(serviceSlugSchema, "home-");
  rejects(serviceSlugSchema, "home--renovation");
  rejects(serviceSlugSchema, "home renovation");
  rejects(serviceSlugParamSchema, { slug: "Invalid" });
  rejects(serviceSlugParamSchema, { slug: "home-renovation", extra: "1" });
  assert.equal(serviceSlugParamSchema.parse({ slug: "home-renovation" }).slug, "home-renovation");
});

test("stored image URL validation accepts https and root-relative paths only; client imageUrl is rejected", () => {
  assert.equal(storedServiceImageUrlSchema.parse("/images/home.jpg"), "/images/home.jpg");
  assert.equal(
    storedServiceImageUrlSchema.parse("https://res.cloudinary.com/demo/image/upload/a.jpg"),
    "https://res.cloudinary.com/demo/image/upload/a.jpg"
  );
  for (const invalid of [
    "",
    "http://example.com/a.jpg",
    "data:image/png;base64,aaa",
    "javascript:alert(1)",
    "//example.com/a.jpg",
    "/images/home page.jpg",
    "/images\\home.jpg",
    "https://example.com/a b.jpg",
    "not-a-url",
    `https://example.com/${"a".repeat(2048)}`,
  ]) {
    rejects(storedServiceImageUrlSchema, invalid);
  }
  assert.equal(storedServiceImageUrlSchema.parse(`/images/${"a".repeat(2030)}.jpg`).length <= 2048, true);
  rejects(createServiceSchema, { ...VALID_CREATE, imageUrl: "http://example.com/a.jpg" } as unknown);
  rejects(updateServiceSchema, { imageUrl: "https://example.com/a.jpg" } as unknown);
});

test("sortOrder and isActive validation", () => {
  assert.equal(createServiceSchema.parse({ ...VALID_CREATE, sortOrder: 0 }).sortOrder, 0);
  assert.equal(
    createServiceSchema.parse({ ...VALID_CREATE, sortOrder: SERVICE_LIMITS.sortOrderMax }).sortOrder,
    10000
  );
  assert.equal(createServiceSchema.parse({ ...VALID_CREATE, isActive: false }).isActive, false);
  for (const sortOrder of [-1, 1.5, 10001, NaN, "1"]) {
    rejects(createServiceSchema, { ...VALID_CREATE, sortOrder });
  }
  for (const isActive of ["true", 1, null]) {
    rejects(createServiceSchema, { ...VALID_CREATE, isActive });
  }
  assert.equal(createServiceSchema.parse({ ...VALID_CREATE, isActive: undefined }).isActive, true);
});

test("nested serviceInfo and deliverables enforce shape, lengths, and limits", () => {
  assert.deepEqual(serviceInfoItemSchema.parse({ iconKey: "ruler", label: " Dimensions " }), {
    iconKey: "ruler",
    label: "Dimensions",
  });
  rejects(serviceInfoItemSchema, { iconKey: "star", label: "Badge" });
  rejects(serviceInfoItemSchema, { iconKey: "home", label: "" });
  rejects(serviceInfoItemSchema, { iconKey: "home", label: "x".repeat(41) });
  rejects(serviceInfoItemSchema, { iconKey: "home", label: "Badge", extra: true });

  assert.equal(serviceInfoSchema.parse(Array.from({ length: 8 }, () => ({ iconKey: "home", label: "Item" }))).length, 8);
  rejects(serviceInfoSchema, Array.from({ length: 9 }, () => ({ iconKey: "home", label: "Item" })));

  assert.deepEqual(deliverablesSchema.parse(["  First  ", "Second"]), ["First", "Second"]);
  assert.equal(deliverablesSchema.parse(["a".repeat(120)])[0].length, 120);
  rejects(deliverablesSchema, [""]);
  rejects(deliverablesSchema, ["   "]);
  rejects(deliverablesSchema, ["a".repeat(121)]);
  rejects(deliverablesSchema, Array.from({ length: 13 }, (_, i) => `Item ${i}`));
  rejects(createServiceSchema, { ...VALID_CREATE, serviceInfo: [{ iconKey: "unknown", label: "X" }] });
});

test("create rejects unknown fields and malformed payloads", () => {
  for (const key of ["description", "ctaLabel", "id", "createdAt", "updatedAt", "enquiries"]) {
    rejects(createServiceSchema, { ...VALID_CREATE, [key]: "value" });
  }
  rejects(createServiceSchema, null);
  rejects(createServiceSchema, []);
});

test("partial updates allow optional clears and reject empty, slug, imageUrl, and unknown fields", () => {
  assert.deepEqual(updateServiceSchema.parse({ isActive: false }), { isActive: false });
  assert.deepEqual(updateServiceSchema.parse({ badgeLabel: null, imagePublicId: null, serviceInfo: null }), {
    badgeLabel: null,
    imagePublicId: null,
    serviceInfo: null,
  });
  assert.deepEqual(updateServiceSchema.parse({ sortOrder: 0 }), { sortOrder: 0 });
  rejects(updateServiceSchema, {});
  rejects(updateServiceSchema, { slug: "new-slug" });
  rejects(updateServiceSchema, { title: "New Title", slug: "new-slug" });
  rejects(updateServiceSchema, { id: "00000000-0000-4000-8000-000000000001" });
  rejects(updateServiceSchema, { ctaLabel: "Book" });
  rejects(updateServiceSchema, { imageUrl: "https://example.com/x.jpg" });
  rejects(updateServiceSchema, { sortOrder: -1 });
  rejects(updateServiceSchema, { isActive: "false" });
});

test("UUID parameter validation", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  assert.equal(serviceIdParamSchema.parse({ id }).id, id);
  rejects(serviceIdParamSchema, { id: "not-a-uuid" });
  rejects(serviceIdParamSchema, {});
  rejects(serviceIdParamSchema, { id, extra: "1" });
});

test("admin query defaults, filters, sorting, and pagination limits", () => {
  assert.deepEqual(parseAdminServiceQuery({}), {
    page: 1,
    pageSize: 10,
    sortBy: "sortOrder",
    sortDir: "asc",
    isActive: "all",
  });
  assert.deepEqual(adminServiceQuerySchema.parse({
    page: "2",
    pageSize: "50",
    search: "  kitchen  ",
    category: "Kitchen Renovation",
    sortBy: "createdAt",
    sortDir: "desc",
    isActive: "true",
  }), {
    page: 2,
    pageSize: 50,
    search: "kitchen",
    category: "Kitchen Renovation",
    sortBy: "createdAt",
    sortDir: "desc",
    isActive: true,
  });
  assert.equal(adminServiceQuerySchema.parse({ isActive: "false" }).isActive, false);
  assert.equal(adminServiceQuerySchema.parse({ isActive: "all" }).isActive, "all");

  rejects(adminServiceQuerySchema, { pageSize: "51" });
  rejects(adminServiceQuerySchema, { page: "0" });
  rejects(adminServiceQuerySchema, { page: "1e2" });
  rejects(adminServiceQuerySchema, { page: "" });
  rejects(adminServiceQuerySchema, { page: "100001" });
  rejects(adminServiceQuerySchema, { isActive: "maybe" });
  rejects(adminServiceQuerySchema, { sortBy: "imageUrl" });
  rejects(adminServiceQuerySchema, { sortDir: "ascending" });
  rejects(adminServiceQuerySchema, { category: "Landscaping" });
  rejects(adminServiceQuerySchema, { search: "" });
  rejects(adminServiceQuerySchema, { search: "a".repeat(101) });
  rejects(adminServiceQuerySchema, { unknown: "value" });
});

test("public query enforces smaller page limit and excludes admin filters", () => {
  assert.deepEqual(parsePublicServiceQuery({}), {
    page: 1,
    pageSize: 10,
    sortBy: "sortOrder",
    sortDir: "asc",
  });
  assert.equal(publicServiceQuerySchema.parse({ pageSize: "20" }).pageSize, 20);
  assert.equal(publicServiceQuerySchema.parse({ sortBy: "title" }).sortBy, "title");
  rejects(publicServiceQuerySchema, { pageSize: "21" });
  rejects(publicServiceQuerySchema, { isActive: "true" });
  rejects(publicServiceQuerySchema, { sortBy: "createdAt" });
  rejects(publicServiceQuerySchema, { sortBy: "updatedAt" });
  rejects(publicServiceQuerySchema, { unknown: "1" });
});

test("URLSearchParams parsing rejects duplicate keys", () => {
  const duplicate = new URLSearchParams("page=1&page=2");
  assert.throws(() => parseAdminServiceQuery(duplicate), /Duplicate query parameter: page/);
  const valid = new URLSearchParams("page=3&pageSize=5&isActive=false");
  assert.equal(parseAdminServiceQuery(valid).page, 3);
  assert.equal(parseAdminServiceQuery(valid).isActive, false);
});

test("Zod issue formatter produces field paths", () => {
  const result = createServiceSchema.safeParse({ ...VALID_CREATE, sortOrder: -2, category: "Other" });
  assert.equal(result.success, false);
  if (!result.success) {
    const issues = toValidationIssues(result.error);
    assert.ok(issues.some((issue) => issue.path === "sortOrder"));
    assert.ok(issues.some((issue) => issue.path === "category"));
    assert.ok(issues.every((issue) => typeof issue.message === "string" && issue.message.length > 0));
  }
});

test("PublicService response type stays compatible with frontend ServiceItem and excludes internal metadata", () => {
  const publicService: PublicService = {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "home-renovation",
    category: "Home Renovation",
    badgeLabel: "Living & Layout",
    title: "Home Renovation",
    shortDescription: "Update living rooms and layouts.",
    fullDescription: "Our Home Renovation service improves the rooms you use most.",
    image: {
      src: "https://res.cloudinary.com/demo/image/upload/home.jpg",
      alt: "Renovated living room",
    },
    serviceInfo: [{ iconKey: "home", label: "Living Spaces" }],
    deliverables: ["Layout updates"],
    ctaLabel: SERVICE_CTA_LABEL,
  };

  const frontendItem: ServiceItem = publicService;
  assert.equal(frontendItem.ctaLabel, "View Service");
  assert.equal(frontendItem.image.alt, "Renovated living room");

  for (const internalKey of ["isActive", "sortOrder", "imagePublicId", "createdAt", "updatedAt", "enquiryCount", "enquiries"]) {
    assert.equal(Object.prototype.hasOwnProperty.call(publicService, internalKey), false);
  }
});

console.log(`\nPASS: All ${passed} service validation test groups completed.`);
