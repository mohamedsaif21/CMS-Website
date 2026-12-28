import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import type { Prisma } from "../src/generated/prisma/client";
import {
  MediaReferenceVerificationError,
  verifyMediaReferences,
} from "../src/lib/media/media-reference-verification";

const fileId = "ik_file_registered_123";
const url = "https://ik.imagekit.io/saifdev/clients/kavis-construction/services/one.png";
const otherFileId = "ik_file_other_456";
const otherUrl = "https://ik.imagekit.io/saifdev/clients/kavis-construction/services/two.png";
const serviceId = randomUUID();
const otherServiceId = randomUUID();

const MODEL_FIELDS = {
  siteContent: { idField: "imagePublicId", urlField: "imageUrl" },
  banner: { idField: "imagePublicId", urlField: "imageUrl" },
  service: { idField: "imagePublicId", urlField: "imageUrl" },
  project: { idField: "coverImagePublicId", urlField: "coverImageUrl" },
  projectImage: { idField: "imagePublicId", urlField: "imageUrl" },
  blog: { idField: "imagePublicId", urlField: "imageUrl" },
  siteSettings: { idField: "logoPublicId", urlField: "logoUrl" },
} as const;

type Delegate = keyof typeof MODEL_FIELDS;
type Row = Record<string, unknown>;
type Dataset = Partial<Record<Delegate, Row[]>>;
type CountCall = { delegate: Delegate; where: Record<string, unknown> };

function makeMockClient(
  dataset: Dataset,
  failure?: { delegate: Delegate; error: unknown },
  expectedExcludeServiceId?: string,
) {
  const calls: CountCall[] = [];
  const client: Record<string, { count: (args: { where: Record<string, unknown> }) => Promise<number> }> = {};

  for (const delegate of Object.keys(MODEL_FIELDS) as Delegate[]) {
    client[delegate] = {
      count: async ({ where }) => {
        calls.push({ delegate, where });
        if (failure?.delegate === delegate) {
          throw failure.error;
        }
        const { idField, urlField } = MODEL_FIELDS[delegate];
        const or = where.OR;
        assert.ok(Array.isArray(or) && or.length === 2, `${delegate} uses a two-branch OR`);
        assert.deepEqual(Object.keys(or[0] as Row), [idField]);
        assert.deepEqual(Object.keys(or[1] as Row), [urlField]);
        assert.equal(where.isActive, undefined);
        assert.equal(where.isPublished, undefined);

        if (delegate === "service" && expectedExcludeServiceId !== undefined) {
          assert.deepEqual(where.id, { not: expectedExcludeServiceId });
        } else {
          assert.equal(where.id, undefined);
        }

        const rows = dataset[delegate] ?? [];
        return rows.filter((row) => {
          if (
            delegate === "service" &&
            expectedExcludeServiceId !== undefined &&
            row.id === expectedExcludeServiceId
          ) {
            return false;
          }
          return (or as Row[]).some((clause) =>
            Object.entries(clause).every(([key, value]) => row[key] === value),
          );
        }).length;
      },
    };
  }

  return { client: client as unknown as Prisma.TransactionClient, calls };
}

const dataset: Dataset = {
  siteContent: [
    { id: randomUUID(), imagePublicId: fileId, imageUrl: otherUrl, isActive: false },
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: url, isActive: true },
    { id: randomUUID(), imagePublicId: fileId, imageUrl: url, isActive: false },
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: otherUrl },
  ],
  banner: [
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: url, isActive: false },
    { id: randomUUID(), imagePublicId: fileId, imageUrl: url, isActive: true },
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: otherUrl },
  ],
  service: [
    { id: serviceId, imagePublicId: fileId, imageUrl: url, isActive: false },
    { id: otherServiceId, imagePublicId: otherFileId, imageUrl: url, isActive: false },
    { id: randomUUID(), imagePublicId: fileId, imageUrl: otherUrl, isActive: true },
  ],
  project: [
    { id: randomUUID(), coverImagePublicId: fileId, coverImageUrl: otherUrl, isActive: false },
    { id: randomUUID(), coverImagePublicId: fileId, coverImageUrl: url, isActive: true },
  ],
  projectImage: [
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: url },
    { id: randomUUID(), imagePublicId: fileId, imageUrl: url },
  ],
  blog: [
    { id: randomUUID(), imagePublicId: fileId, imageUrl: otherUrl, isPublished: false },
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: url, isPublished: false },
    { id: randomUUID(), imagePublicId: otherFileId, imageUrl: otherUrl, isPublished: true },
  ],
  siteSettings: [
    { id: 1, logoPublicId: fileId, logoUrl: url },
    { id: 2, logoPublicId: otherFileId, logoUrl: otherUrl },
  ],
};

async function main() {
  const all = makeMockClient(dataset);
  const allResult = await verifyMediaReferences(all.client, { fileId, url });
  assert.deepEqual(allResult.counts, {
    SiteContent: 3,
    Banner: 2,
    Service: 3,
    Project: 2,
    ProjectImage: 2,
    Blog: 2,
    SiteSettings: 1,
  });
  assert.equal(allResult.totalMatchingRecords, 15);
  assert.deepEqual(
    all.calls.map((call) => call.delegate),
    ["siteContent", "banner", "service", "project", "projectImage", "blog", "siteSettings"],
  );

  const excluded = makeMockClient(dataset, undefined, serviceId);
  const excludedResult = await verifyMediaReferences(excluded.client, {
    fileId,
    url,
    excludeServiceId: serviceId,
  });
  assert.deepEqual(excludedResult.counts, { ...allResult.counts, Service: 2 });
  assert.equal(excludedResult.totalMatchingRecords, 14);
  assert.equal(excluded.calls.length, 7);

  const dbError = Object.assign(new Error("write conflict"), { code: "P2034" });
  const failing = makeMockClient(dataset, { delegate: "blog", error: dbError });
  await assert.rejects(
    () => verifyMediaReferences(failing.client, { fileId, url }),
    (error: unknown) => error === dbError,
  );
  assert.equal(failing.calls.length, 6);

  const invalidInputs: unknown[] = [
    null,
    undefined,
    {},
    { fileId: "", url },
    { fileId: "   ", url },
    { fileId: ` ${fileId}`, url },
    { fileId: 123, url },
    { fileId: "x".repeat(256), url },
    { fileId, url: "" },
    { fileId, url: "   " },
    { fileId, url: ` ${url}` },
    { fileId, url: 123 },
    { fileId, url: "x".repeat(2049) },
    { fileId, url, excludeServiceId: "not-a-uuid" },
    { fileId, url, excludeServiceId: "" },
  ];
  for (const input of invalidInputs) {
    const invalid = makeMockClient(dataset);
    await assert.rejects(
      () => verifyMediaReferences(invalid.client, input as never),
      MediaReferenceVerificationError,
    );
    assert.equal(invalid.calls.length, 0);
  }

  console.log("All media reference verification tests passed.");
}

void main();
