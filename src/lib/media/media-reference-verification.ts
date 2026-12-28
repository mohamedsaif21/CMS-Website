import "server-only";

import type { Prisma } from "../../generated/prisma/client";

export type MediaReferenceModel =
  | "SiteContent"
  | "Banner"
  | "Service"
  | "Project"
  | "ProjectImage"
  | "Blog"
  | "SiteSettings";

export type MediaReferenceCounts = Readonly<Record<MediaReferenceModel, number>>;

export type MediaReferenceVerificationResult = Readonly<{
  counts: MediaReferenceCounts;
  totalMatchingRecords: number;
}>;

export type VerifyMediaReferencesInput = Readonly<{
  fileId: string;
  url: string;
  excludeServiceId?: string;
}>;

export class MediaReferenceVerificationError extends Error {
  readonly code = "MEDIA_REFERENCE_INVALID_INPUT" as const;

  constructor(message: string) {
    super(message);
    this.name = "MediaReferenceVerificationError";
  }
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertNonEmptyIdentity(
  value: unknown,
  label: string,
  maxLength: number,
): asserts value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value !== value.trim() ||
    value.length > maxLength
  ) {
    throw new MediaReferenceVerificationError(
      `${label} must be a non-empty trimmed string of at most ${maxLength} characters`,
    );
  }
}

function assertUuid(value: unknown, label: string): asserts value is string {
  if (typeof value !== "string" || !UUID_REGEX.test(value)) {
    throw new MediaReferenceVerificationError(`${label} must be a valid UUID`);
  }
}

/**
 * Verifies whether a registered media asset is referenced by any of the seven
 * content tables, using exact `fileId`/public-id or exact URL matches.
 *
 * Caller-owned transaction and locking contract:
 * - The caller owns `tx` and its isolation level; this helper never opens,
 *   commits, or rolls back a transaction.
 * - Callers must first lock the target `services` row (`FOR UPDATE` when it
 *   exists) and acquire the transaction-scoped media-asset advisory lock via
 *   `withMediaAssetAdvisoryLock(tx, mediaAsset.id, ...)` before calling this
 *   helper, following the shared lock ordering in `media-asset-lock.ts`.
 * - Under Serializable isolation, advisory locking does not refresh the
 *   transaction snapshot; callers must re-read authoritative rows after
 *   acquiring the lock and map P2034/40001/40P01 conflicts to controlled 409s.
 *
 * Includes inactive records and unpublished content; excludes only the
 * explicitly identified `excludeServiceId` row in `Service`. Each model uses a
 * single OR predicate so rows matching both public id and URL are counted once.
 * Query failures are propagated unchanged and never treated as zero references.
 */
export async function verifyMediaReferences(
  tx: Prisma.TransactionClient,
  input: VerifyMediaReferencesInput,
): Promise<MediaReferenceVerificationResult> {
  if (typeof input !== "object" || input === null) {
    throw new MediaReferenceVerificationError(
      "Media reference verification requires fileId and url",
    );
  }
  assertNonEmptyIdentity(input.fileId, "fileId", 255);
  assertNonEmptyIdentity(input.url, "url", 2048);
  if (input.excludeServiceId !== undefined) {
    assertUuid(input.excludeServiceId, "excludeServiceId");
  }

  const { fileId, url, excludeServiceId } = input;

  const counts: MediaReferenceCounts = {
    SiteContent: await tx.siteContent.count({
      where: { OR: [{ imagePublicId: fileId }, { imageUrl: url }] },
    }),
    Banner: await tx.banner.count({
      where: { OR: [{ imagePublicId: fileId }, { imageUrl: url }] },
    }),
    Service: await tx.service.count({
      where: {
        ...(excludeServiceId !== undefined
          ? { id: { not: excludeServiceId } }
          : {}),
        OR: [{ imagePublicId: fileId }, { imageUrl: url }],
      },
    }),
    Project: await tx.project.count({
      where: { OR: [{ coverImagePublicId: fileId }, { coverImageUrl: url }] },
    }),
    ProjectImage: await tx.projectImage.count({
      where: { OR: [{ imagePublicId: fileId }, { imageUrl: url }] },
    }),
    Blog: await tx.blog.count({
      where: { OR: [{ imagePublicId: fileId }, { imageUrl: url }] },
    }),
    SiteSettings: await tx.siteSettings.count({
      where: { OR: [{ logoPublicId: fileId }, { logoUrl: url }] },
    }),
  };

  const totalMatchingRecords = Object.values(counts).reduce(
    (total, count) => total + count,
    0,
  );

  return { counts, totalMatchingRecords };
}
