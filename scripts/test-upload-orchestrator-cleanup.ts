import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createCleanupRegistry,
  runCleanup,
  sanitizeCleanupError,
  type CleanupExecutor,
} from "./upload-orchestrator-cleanup";

type FakeAsset = {
  fileKey: string;
  status: "UPLOADING" | "PENDING";
};

type FakeUser = { id: string };

function makeFakeDatabase(seed: {
  assets: FakeAsset[];
  users: FakeUser[];
}) {
  const assets = new Map<string, FakeAsset>(
    seed.assets.map((asset) => [asset.fileKey, { ...asset }]),
  );
  const users = new Map<string, FakeUser>(
    seed.users.map((user) => [user.id, { ...user }]),
  );
  const deletedAssets: string[] = [];
  const deletedUsers: string[] = [];
  const fingerprint = async (): Promise<string> =>
    JSON.stringify({
      assets: [...assets.values()].sort((a, b) => a.fileKey.localeCompare(b.fileKey)),
      users: [...users.values()].sort((a, b) => a.id.localeCompare(b.id)),
    });
  return {
    assets,
    users,
    deletedAssets,
    deletedUsers,
    fingerprint,
    executor: {
      deleteMediaAssetByFileKey: async (fileKey: string) => {
        deletedAssets.push(fileKey);
        assets.delete(fileKey);
        return { count: 1 };
      },
      deleteUserById: async (id: string) => {
        deletedUsers.push(id);
        users.delete(id);
        return { count: 1 };
      },
      fingerprint,
    } satisfies CleanupExecutor,
  };
}

async function captureConsoleErrors<T>(fn: () => Promise<T>) {
  const logs: unknown[][] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => { logs.push(args); };
  try {
    return { result: await fn(), logs };
  } finally {
    console.error = original;
  }
}

async function main() {
  const unrelatedAssetKey = `unrelated-${randomUUID()}`;
  const unrelatedUserId = `user-${randomUUID()}`;

  {
    const registry = createCleanupRegistry();
    const db = makeFakeDatabase({
      assets: [{ fileKey: unrelatedAssetKey, status: "UPLOADING" }],
      users: [{ id: unrelatedUserId }],
    });
    const beforeFingerprint = await db.fingerprint();
    let providerCalled = false;

    const simulatedRun = async (): Promise<void> => {
      try {
        const createdKey = `test-${randomUUID()}`;
        db.assets.set(createdKey, { fileKey: createdKey, status: "UPLOADING" });
        registry.trackAsset(createdKey);
        registry.trackAsset(createdKey);
        throw new assert.AssertionError({
          message: "assertion failed after intent creation",
          actual: false,
          expected: true,
          operator: "==",
        });
      } finally {
        providerCalled = true;
      }
    };

    let caught: unknown;
    try {
      await simulatedRun();
    } catch (error) {
      caught = error;
    }
    assert.ok(caught instanceof assert.AssertionError);
    assert.equal(providerCalled, true);
    assert.equal(registry.targets().length, 1);
    assert.equal(registry.targets()[0].kind, "mediaAsset");

    const report = await runCleanup(registry, db.executor, beforeFingerprint);
    assert.equal(report.ok, true);
    assert.equal(report.errors.length, 0);
    assert.equal(report.fingerprintMatches, true);
    assert.equal(db.deletedAssets.length, 1);
    assert.equal(db.deletedUsers.length, 0);
    assert.equal(db.assets.has(unrelatedAssetKey), true);
    assert.equal(db.users.has(unrelatedUserId), true);
    console.log("PASS: assertion failure after intent creation leaves no untracked records");
  }

  {
    const registry = createCleanupRegistry();
    const firstKey = `first-${randomUUID()}`;
    const secondKey = `second-${randomUUID()}`;
    const userId = `user-${randomUUID()}`;
    const db = makeFakeDatabase({
      assets: [
        { fileKey: firstKey, status: "UPLOADING" },
        { fileKey: secondKey, status: "PENDING" },
        { fileKey: unrelatedAssetKey, status: "UPLOADING" },
      ],
      users: [{ id: userId }, { id: unrelatedUserId }],
    });
    const beforeFingerprint = await db.fingerprint();
    registry.trackAsset(firstKey);
    registry.trackAsset(secondKey);
    registry.trackUser(userId);

    const leakedError = Object.assign(new Error("DATABASE_URL=postgres://secret https://evil.example/token=SECRET"), {
      code: "P2002",
    });
    const executor: CleanupExecutor = {
      ...db.executor,
      deleteMediaAssetByFileKey: async (fileKey: string) => {
        if (fileKey === firstKey) throw leakedError;
        return db.executor.deleteMediaAssetByFileKey(fileKey);
      },
    };

    const { result, logs } = await captureConsoleErrors(() =>
      runCleanup(registry, executor, beforeFingerprint),
    );
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 1);
    assert.equal(result.targets.length, 3);
    assert.equal(result.fingerprintMatches, false);
    assert.deepEqual(result.errors[0], {
      target: { kind: "mediaAsset", id: firstKey },
      name: "Error",
      code: "P2002",
    });
    assert.deepEqual(db.deletedAssets, [secondKey]);
    assert.deepEqual(db.deletedUsers, [userId]);
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes("[test-cleanup-error]"), true);
    assert.equal(serialized.includes("[test-cleanup-fingerprint-mismatch]"), true);
    for (const secret of [
      "DATABASE_URL",
      "postgres://secret",
      "evil.example",
      "token=SECRET",
    ]) {
      assert.equal(serialized.includes(secret), false, `sensitive value leaked: ${secret}`);
    }
    console.log("PASS: cleanup failure reporting is sanitized and attempts all targets");
  }

  {
    const registry = createCleanupRegistry();
    const preExisting = [
      { fileKey: `pre-${randomUUID()}`, status: "UPLOADING" as const },
      { fileKey: `pre-${randomUUID()}`, status: "PENDING" as const },
    ];
    const db = makeFakeDatabase({
      assets: preExisting,
      users: [{ id: unrelatedUserId }],
    });
    const beforeFingerprint = await db.fingerprint();
    assert.equal(
      sanitizeCleanupError({ code: "not-safe!" }).code,
      undefined,
    );

    const emptyReport = await runCleanup(registry, db.executor, beforeFingerprint);
    assert.equal(emptyReport.ok, true);
    assert.equal(emptyReport.targets.length, 0);
    assert.deepEqual(db.deletedAssets, []);
    assert.deepEqual(db.deletedUsers, []);
    assert.equal(await db.fingerprint(), beforeFingerprint);

    const orderedDb = makeFakeDatabase({ assets: [], users: [] });
    const orderedBefore = await orderedDb.fingerprint();
    const orderedUser = `ordered-user-${randomUUID()}`;
    const orderedAsset = `ordered-${randomUUID()}`;
    orderedDb.users.set(orderedUser, { id: orderedUser });
    orderedDb.assets.set(orderedAsset, { fileKey: orderedAsset, status: "UPLOADING" });
    const orderedRegistry = createCleanupRegistry();
    orderedRegistry.trackUser(orderedUser);
    orderedRegistry.trackAsset(orderedAsset);
    const operations: string[] = [];
    const orderedExecutor: CleanupExecutor = {
      deleteMediaAssetByFileKey: async (fileKey) => {
        operations.push("asset");
        return orderedDb.executor.deleteMediaAssetByFileKey(fileKey);
      },
      deleteUserById: async (id) => {
        operations.push("user");
        return orderedDb.executor.deleteUserById(id);
      },
      fingerprint: orderedDb.fingerprint,
    };

    const report = await runCleanup(orderedRegistry, orderedExecutor, orderedBefore);
    assert.equal(report.ok, true);
    assert.deepEqual(operations, ["asset", "user"]);
    assert.equal(await orderedDb.fingerprint(), orderedBefore);
    assert.deepEqual(db.deletedAssets, []);
    assert.deepEqual(db.deletedUsers, []);
    assert.equal(await db.fingerprint(), beforeFingerprint);
    console.log("PASS: cleanup preserves unrelated records and performs no status-based deletion");
  }

  console.log("All cleanup reliability tests passed.");
}

main().catch((error) => { console.error(error); process.exit(1); });
