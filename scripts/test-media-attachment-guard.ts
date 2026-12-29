import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import type { Prisma } from "../src/generated/prisma/client";
import type { ImageKitMediaConfig } from "../src/lib/media/config";
import {
  MediaAttachmentError,
  attachRegisteredMedia,
} from "../src/lib/media/media-attachment-guard";

const config = {
  urlEndpoint: "https://ik.imagekit.io/saifdev",
  rootFolder: "/clients/kavis-construction",
  timeoutMs: 1_000,
} as unknown as ImageKitMediaConfig;

const assetId = randomUUID();
const actorUserId = randomUUID();
const otherUserId = randomUUID();
const fileKey = randomUUID();
const fileName = `${fileKey}.png`;
const filePath = `/clients/kavis-construction/services/${fileName}`;
const fileId = "ik_file_registered_123";
const url = `https://ik.imagekit.io/saifdev/clients/kavis-construction/services/${fileName}?updatedAt=1700000000000`;

type Row = Record<string, unknown>;

function makeAsset(overrides: Row = {}): Row {
  return {
    id: assetId,
    fileKey,
    fileName,
    filePath,
    destination: "services",
    mimeType: "image/png",
    sizeBytes: 1234,
    width: 50,
    height: 25,
    status: "PENDING",
    fileId,
    url,
    uploadedById: actorUserId,
    expiresAt: new Date(Date.now() + 3_600_000),
    deleteAttempts: 0,
    lastDeleteAttemptAt: null,
    deletionClaimId: null,
    deletionClaimedAt: null,
    deletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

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

function matchesValue(actual: unknown, filter: unknown): boolean {
  if (filter === null) return actual === null;
  if (filter && typeof filter === "object" && !(filter instanceof Date)) {
    const f = filter as Record<string, unknown>;
    if ("not" in f) return actual !== f.not;
    if ("gt" in f) {
      return (
        actual instanceof Date &&
        f.gt instanceof Date &&
        actual.getTime() > f.gt.getTime()
      );
    }
    if ("OR" in f) {
      return (f.OR as unknown[]).some((clause) => matchesValue(actual, clause));
    }
    if ("equals" in f) return matchesValue(actual, f.equals);
  }
  return actual === filter;
}

function matchesWhere(row: Row, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, filter]) => {
    if (key === "AND") {
      return (filter as Record<string, unknown>[]).every((w) =>
        matchesWhere(row, w),
      );
    }
    if (key === "OR") {
      return (filter as Record<string, unknown>[]).some((w) =>
        matchesWhere(row, w),
      );
    }
    return matchesValue(row[key], filter);
  });
}

type MockOptions = {
  initialAsset?: Row | null;
  reloadedAsset?: Row | null;
  casAsset?: Row | null;
  references?: Partial<Record<Delegate, number>>;
  referenceDelayMs?: number;
  beforeCas?: (where: Record<string, unknown>) => void | Promise<void>;
  lockError?: unknown;
  casError?: unknown;
};

function makeTx(options: MockOptions = {}) {
  const calls: string[] = [];
  const lockCalls: { query: string; values: unknown[] }[] = [];
  const casCalls: { where: Record<string, unknown>; data: Row }[] = [];
  const referenceCalls: { delegate: Delegate; where: Record<string, unknown> }[] = [];
  let lastReferenceFinishedAt = 0;
  const initial = options.initialAsset === undefined ? makeAsset() : options.initialAsset;
  const reloaded =
    options.reloadedAsset === undefined ? initial : options.reloadedAsset;
  let current = reloaded;

  const client: Record<string, unknown> = {
    $queryRaw: async (query: TemplateStringsArray, ...values: unknown[]) => {
      calls.push("$queryRaw");
      lockCalls.push({ query: query.join("?"), values });
      if (options.lockError !== undefined) throw options.lockError;
      return [{ lock: 1 }];
    },
    mediaAsset: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        if (where.fileId !== undefined) {
          calls.push("findUnique:fileId");
          assert.deepEqual(where, { fileId });
          return initial;
        }
        calls.push("findUnique:id");
        assert.deepEqual(where, { id: assetId });
        return current;
      },
      updateManyAndReturn: async ({
        where,
        data,
      }: {
        where: Record<string, unknown>;
        data: Row;
      }) => {
        calls.push("updateManyAndReturn");
        casCalls.push({ where, data });
        await options.beforeCas?.(where);
        if (options.casError !== undefined) throw options.casError;
        const candidate = options.casAsset === undefined ? current : options.casAsset;
        if (candidate && matchesWhere(candidate, where)) {
          current = { ...candidate, ...data };
          return [current];
        }
        return [];
      },
    },
  };

  for (const delegate of Object.keys(MODEL_FIELDS) as Delegate[]) {
    client[delegate] = {
      count: async ({ where }: { where: Record<string, unknown> }) => {
        calls.push(`count:${delegate}`);
        referenceCalls.push({ delegate, where });
        const { idField, urlField } = MODEL_FIELDS[delegate];
        const or = where.OR as Row[];
        assert.ok(Array.isArray(or) && or.length === 2);
        assert.deepEqual(Object.keys(or[0]), [idField]);
        assert.deepEqual(Object.keys(or[1]), [urlField]);
        assert.equal(where.id, undefined);
        assert.equal(where.isActive, undefined);
        assert.equal(where.isPublished, undefined);
        if (options.referenceDelayMs) {
          await new Promise((resolve) => setTimeout(resolve, options.referenceDelayMs));
        }
        lastReferenceFinishedAt = Date.now();
        return options.references?.[delegate] ?? 0;
      },
    };
  }

  return {
    tx: client as unknown as Prisma.TransactionClient,
    calls,
    lockCalls,
    casCalls,
    referenceCalls,
    getAsset: () => current,
    getLastReferenceFinishedAt: () => lastReferenceFinishedAt,
  };
}

const input = { fileId, actorUserId, destination: "services" as const, config };

async function expectAttachmentError(
  run: () => Promise<unknown>,
  code: MediaAttachmentError["code"],
  status: number,
): Promise<MediaAttachmentError> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof MediaAttachmentError, `expected MediaAttachmentError, got ${String(error)}`);
    assert.equal(error.code, code);
    assert.equal(error.status, status);
    return error;
  }
  assert.fail(`expected MediaAttachmentError(${code})`);
}

async function main() {
  const success = makeTx();
  const result = await attachRegisteredMedia(success.tx, input);
  assert.equal(result.id, assetId);
  assert.equal(result.fileId, fileId);
  assert.equal(result.fileKey, fileKey);
  assert.equal(result.fileName, fileName);
  assert.equal(result.filePath, filePath);
  assert.equal(result.destination, "services");
  assert.equal(result.mimeType, "image/png");
  assert.equal(result.sizeBytes, 1234);
  assert.equal(result.width, 50);
  assert.equal(result.height, 25);
  assert.equal(result.status, "ATTACHED");
  assert.equal(result.expiresAt, null);
  assert.equal(result.uploadedById, actorUserId);
  assert.equal(success.lockCalls.length, 1);
  assert.equal(
    success.lockCalls[0].query,
    "SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ?::text, 0))::text AS lock",
  );
  assert.deepEqual(success.lockCalls[0].values, [assetId]);
  assert.ok(success.calls.indexOf("$queryRaw") < success.calls.indexOf("findUnique:id"));
  assert.ok(success.calls.indexOf("$queryRaw") < success.calls.indexOf("updateManyAndReturn"));
  assert.equal(success.referenceCalls.length, 7);
  assert.equal(success.casCalls.length, 1);
  assert.deepEqual(success.casCalls[0].data, { status: "ATTACHED", expiresAt: null });
  assert.equal(success.casCalls[0].where.status, "PENDING");
  assert.equal(success.casCalls[0].where.uploadedById, actorUserId);
  assert.equal(success.casCalls[0].where.fileId, fileId);
  assert.equal(success.casCalls[0].where.url, url);
  assert.equal(success.casCalls[0].where.deleteAttempts, 0);
  assert.equal(success.casCalls[0].where.lastDeleteAttemptAt, null);
  assert.equal(success.casCalls[0].where.deletionClaimId, null);
  assert.equal(success.casCalls[0].where.deletionClaimedAt, null);
  assert.equal(success.casCalls[0].where.deletedAt, null);
  assert.equal(success.casCalls[0].where.AND, undefined);
  const expiryFilter = success.casCalls[0].where.expiresAt as { gt?: unknown };
  assert.ok(expiryFilter && expiryFilter.gt instanceof Date);
  assert.ok(Math.abs(Date.now() - expiryFilter.gt.getTime()) < 10_000);
  assert.equal(success.getAsset()?.status, "ATTACHED");
  assert.equal(success.getAsset()?.expiresAt, null);

  const notFoundCases = [
    makeTx({ initialAsset: null }),
    makeTx({ reloadedAsset: makeAsset({ uploadedById: otherUserId }) }),
    makeTx({ reloadedAsset: makeAsset({ uploadedById: null }) }),
    makeTx({ reloadedAsset: null }),
  ];
  const notFoundErrors: string[] = [];
  for (const mock of notFoundCases) {
    const error = await expectAttachmentError(
      () => attachRegisteredMedia(mock.tx, input),
      "SERVICE_MEDIA_NOT_FOUND",
      404,
    );
    notFoundErrors.push(`${error.code}:${error.status}:${error.message}`);
    assert.equal(mock.casCalls.length, 0);
    assert.notEqual(mock.getAsset()?.status, "ATTACHED");
  }
  assert.equal(new Set(notFoundErrors).size, 1);

  const guardCases: { name: string; mock: ReturnType<typeof makeTx>; code?: MediaAttachmentError["code"]; status?: number }[] = [
    { name: "destination", mock: makeTx({ reloadedAsset: makeAsset({ destination: "hero" }) }) },
    { name: "status", mock: makeTx({ reloadedAsset: makeAsset({ status: "UPLOADING" }) }) },
    { name: "deleteAttempts", mock: makeTx({ reloadedAsset: makeAsset({ deleteAttempts: 1 }) }) },
    { name: "lastDeleteAttemptAt", mock: makeTx({ reloadedAsset: makeAsset({ lastDeleteAttemptAt: new Date() }) }) },
    { name: "deletionClaimId", mock: makeTx({ reloadedAsset: makeAsset({ deletionClaimId: randomUUID() }) }) },
    { name: "deletionClaimedAt", mock: makeTx({ reloadedAsset: makeAsset({ deletionClaimedAt: new Date() }) }) },
    { name: "deletedAt", mock: makeTx({ reloadedAsset: makeAsset({ deletedAt: new Date() }) }) },
    { name: "fileKey", mock: makeTx({ reloadedAsset: makeAsset({ fileKey: "not-a-uuid" }) }) },
    { name: "fileName", mock: makeTx({ reloadedAsset: makeAsset({ fileName: "wrong.png" }) }) },
    { name: "filePath", mock: makeTx({ reloadedAsset: makeAsset({ filePath: "/clients/other/services/x.png" }) }) },
    { name: "mimeType", mock: makeTx({ reloadedAsset: makeAsset({ mimeType: "image/gif" }) }) },
    { name: "sizeBytes", mock: makeTx({ reloadedAsset: makeAsset({ sizeBytes: 0 }) }) },
    { name: "dimensions", mock: makeTx({ reloadedAsset: makeAsset({ width: 9999 }) }) },
    { name: "url", mock: makeTx({ reloadedAsset: makeAsset({ url: "https://evil.example/x.png" }) }) },
    { name: "cmsReference", mock: makeTx({ references: { siteSettings: 1 } }) },
    { name: "expired", mock: makeTx({ reloadedAsset: makeAsset({ expiresAt: new Date(Date.now() - 1_000) }) }) },
  ];
  for (const { name, mock } of guardCases) {
    const before = mock.getAsset();
    const error = await expectAttachmentError(
      () => attachRegisteredMedia(mock.tx, input),
      "SERVICE_MEDIA_CONFLICT",
      409,
    );
    assert.equal(mock.casCalls.length, 0, `${name} must not run CAS`);
    assert.deepEqual(mock.getAsset(), before, `${name} must leave metadata unchanged`);
    if (name === "cmsReference") {
      assert.equal(error.referenceResult?.totalMatchingRecords, 1);
      assert.equal(mock.referenceCalls.length, 7);
    }
  }

  const casExpired = makeTx({
    casAsset: makeAsset({ expiresAt: new Date(Date.now() - 1_000) }),
  });
  await expectAttachmentError(
    () => attachRegisteredMedia(casExpired.tx, input),
    "SERVICE_MEDIA_CONFLICT",
    409,
  );
  assert.equal(casExpired.casCalls.length, 1);
  assert.equal(casExpired.getAsset()?.status, "PENDING");

  const casNullExpiry = makeTx({ casAsset: makeAsset({ expiresAt: null }) });
  await expectAttachmentError(
    () => attachRegisteredMedia(casNullExpiry.tx, input),
    "SERVICE_MEDIA_CONFLICT",
    409,
  );
  assert.equal(casNullExpiry.casCalls.length, 1);
  assert.equal(casNullExpiry.getAsset()?.status, "PENDING");

  const casFreshHolder: { mock?: ReturnType<typeof makeTx> } = {};
  const casFreshOptions: MockOptions = {
    referenceDelayMs: 15,
    beforeCas: (where) => {
      const gt = (where.expiresAt as { gt?: unknown })?.gt;
      assert.ok(gt instanceof Date);
      const finished = casFreshHolder.mock?.getLastReferenceFinishedAt() ?? 0;
      assert.ok(finished > 0);
      assert.ok(
        gt.getTime() >= finished - 2,
        "CAS expiry threshold must be captured after the reference scan",
      );
      casFreshOptions.casAsset = makeAsset({
        expiresAt: new Date(gt.getTime() - 1),
      });
    },
  };
  casFreshHolder.mock = makeTx(casFreshOptions);
  await expectAttachmentError(
    () => attachRegisteredMedia(casFreshHolder.mock!.tx, input),
    "SERVICE_MEDIA_CONFLICT",
    409,
  );
  assert.equal(casFreshHolder.mock!.casCalls.length, 1);
  assert.equal(casFreshHolder.mock!.getAsset()?.status, "PENDING");

  const casRaced = makeTx({ casAsset: null });
  await expectAttachmentError(
    () => attachRegisteredMedia(casRaced.tx, input),
    "SERVICE_MEDIA_CONFLICT",
    409,
  );
  assert.equal(casRaced.casCalls.length, 1);

  for (const code of ["P2034", "40001", "40P01"]) {
    const dbError = Object.assign(new Error("serialization failure"), { code });
    for (const mock of [
      makeTx({ lockError: dbError }),
      makeTx({ casError: dbError }),
    ]) {
      const error = await expectAttachmentError(
        () => attachRegisteredMedia(mock.tx, input),
        "SERVICE_MEDIA_CONFLICT",
        409,
      );
      assert.equal(error.cause, dbError);
      assert.equal(mock.getAsset()?.status, "PENDING");
    }
  }

  const unexpectedError = Object.assign(new Error("connection lost"), { code: "P1001" });
  const failing = makeTx({ casError: unexpectedError });
  await assert.rejects(
    () => attachRegisteredMedia(failing.tx, input),
    (error: unknown) => error === unexpectedError,
  );
  assert.equal(failing.getAsset()?.status, "PENDING");

  const invalidInputs: unknown[] = [
    null,
    undefined,
    {},
    { ...input, fileId: "" },
    { ...input, fileId: ` ${fileId}` },
    { ...input, fileId: "x".repeat(256) },
    { ...input, actorUserId: "not-a-uuid" },
    { ...input, destination: "_testing" },
  ];
  for (const invalid of invalidInputs) {
    const mock = makeTx();
    await expectAttachmentError(
      () => attachRegisteredMedia(mock.tx, invalid as never),
      "MEDIA_ATTACHMENT_INVALID_INPUT",
      400,
    );
    assert.equal(mock.calls.length, 0);
  }

  console.log("All media attachment guard tests passed.");
}

void main();
