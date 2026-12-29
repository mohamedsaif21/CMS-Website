import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import {
  MEDIA_ASSET_ADVISORY_LOCK_NAMESPACE,
  acquireMediaAssetAdvisoryLock,
  mediaAssetAdvisoryLockKey,
  withMediaAssetAdvisoryLock,
  type MediaAssetAdvisoryLockClient,
} from "../src/lib/media/media-asset-lock";

function makeMockClient() {
  const calls: { query: string; values: unknown[] }[] = [];
  const client: MediaAssetAdvisoryLockClient = {
    $queryRaw: async (query, ...values) => {
      calls.push({ query: query.join("?"), values });
      return [{ lock: 1 }];
    },
  };
  return { client, calls };
}

async function main() {
  const assetId = randomUUID();
  assert.equal(
    mediaAssetAdvisoryLockKey(assetId),
    `${MEDIA_ASSET_ADVISORY_LOCK_NAMESPACE}${assetId}`,
  );
  assert.throws(() => mediaAssetAdvisoryLockKey("not-a-uuid"));
  assert.throws(() => mediaAssetAdvisoryLockKey(""));

  const { client, calls } = makeMockClient();
  await acquireMediaAssetAdvisoryLock(client, assetId);
  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].query,
    "SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ?::text, 0))::text AS lock",
  );
  assert.deepEqual(calls[0].values, [assetId]);

  const invalid = makeMockClient();
  await assert.rejects(
    () => acquireMediaAssetAdvisoryLock(invalid.client, "not-a-uuid"),
    /valid UUID/,
  );
  assert.equal(invalid.calls.length, 0);

  const order: string[] = [];
  const result = await withMediaAssetAdvisoryLock(client, assetId, async () => {
    order.push("callback");
    return "ok";
  });
  assert.equal(result, "ok");
  assert.deepEqual(order, ["callback"]);
  assert.equal(calls.length, 2);

  console.log("All media asset advisory lock helper tests passed.");
}

void main();
