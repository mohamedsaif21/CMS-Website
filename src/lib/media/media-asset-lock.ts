import "server-only";

export type MediaAssetAdvisoryLockClient = {
  $queryRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
};

export const MEDIA_ASSET_ADVISORY_LOCK_NAMESPACE = "kavis:media-asset:";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Shared transaction-scoped advisory lock keyed by immutable MediaAsset.id.
 *
 * Lock ordering for all attachment, replacement, deletion, and cleanup flows:
 * 1. Lock the `services` row with SELECT ... FOR UPDATE when a service row exists.
 * 2. Acquire this media-asset advisory lock by MediaAsset.id.
 * 3. Re-read authoritative rows after the lock, then validate, scan, and CAS.
 *
 * Deterministic multi-asset ordering: collect unique MediaAsset.id values,
 * sort them ascending (lexicographic UUID order), and acquire locks in that
 * order so concurrent transactions cannot deadlock on lock acquisition order.
 *
 * Serializable snapshot limitation: pg_advisory_xact_lock serializes critical
 * sections but does NOT refresh the transaction snapshot. Reads performed before
 * the lock remain on the original snapshot under Serializable isolation; always
 * re-read authoritative rows after acquiring the lock, and map Prisma P2034 or
 * PostgreSQL 40001/40P01 conflicts to controlled 409 responses.
 */
export function mediaAssetAdvisoryLockKey(assetId: string): string {
  if (typeof assetId !== "string" || !UUID_REGEX.test(assetId)) {
    throw new Error("MediaAsset advisory lock requires a valid UUID");
  }
  return `${MEDIA_ASSET_ADVISORY_LOCK_NAMESPACE}${assetId}`;
}

export async function acquireMediaAssetAdvisoryLock(
  tx: MediaAssetAdvisoryLockClient,
  assetId: string,
): Promise<void> {
  mediaAssetAdvisoryLockKey(assetId);
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('kavis:media-asset:' || ${assetId}::text, 0))::text AS lock`;
}

export async function withMediaAssetAdvisoryLock<T>(
  tx: MediaAssetAdvisoryLockClient,
  assetId: string,
  fn: () => Promise<T>,
): Promise<T> {
  await acquireMediaAssetAdvisoryLock(tx, assetId);
  return fn();
}
