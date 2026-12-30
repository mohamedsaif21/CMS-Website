import { randomUUID } from "node:crypto";
import { Prisma, type MediaAsset } from "../../generated/prisma/client";
import { prisma } from "../db";
import { getImageKitMediaConfig } from "../media/config";
import {
  MediaAttachmentError,
  attachRegisteredMedia,
} from "../media/media-attachment-guard";
import { acquireMediaAssetAdvisoryLock } from "../media/media-asset-lock";
import { verifyMediaReferences } from "../media/media-reference-verification";
import {
  PUBLIC_SERVICE_SORT_FIELDS,
  SERVICE_LIMITS,
} from "./constants";
import {
  isEnquiryForeignKeyViolation,
  isSlugUniqueViolation,
  mapServiceDatabaseError,
  ServiceError,
  ServiceHasEnquiriesError,
  ServiceMediaConflictError,
  ServiceNotFoundError,
  ServiceSlugConflictError,
  ServiceValidationError,
} from "./errors";
import { toAdminService, toPublicService } from "./serializer";
import type {
  AdminService,
  AdminServiceDeleteData,
  PaginationMeta,
  PublicService,
  ServiceListData,
} from "./types";
import {
  serviceSlugSchema,
  type AdminServiceQuery,
  type CreateServiceInput,
  type PublicServiceQuery,
  type UpdateServiceInput,
} from "../../validations/service";

const MAX_SLUG_SUFFIX = 100;
const MAX_SERIALIZABLE_ATTEMPTS = 5;

type SortField = "sortOrder" | "title" | "createdAt" | "updatedAt";

export function generateServiceSlug(title: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SERVICE_LIMITS.slugMax)
    .replace(/-+$/g, "");

  if (serviceSlugSchema.safeParse(base).success) {
    return base;
  }

  return `service-${randomUUID().slice(0, 8)}`;
}

function slugCandidates(base: string): string[] {
  const candidates = [base];

  for (let suffix = 2; suffix <= MAX_SLUG_SUFFIX; suffix++) {
    const tail = `-${suffix}`;
    const candidate = `${base.slice(0, SERVICE_LIMITS.slugMax - tail.length)}${tail}`;
    if (serviceSlugSchema.safeParse(candidate).success) {
      candidates.push(candidate);
    }
  }

  return candidates;
}

function buildWhere(filters: {
  category?: string;
  search?: string;
  isActive?: boolean | "all";
}): Prisma.ServiceWhereInput {
  const where: Prisma.ServiceWhereInput = {};

  if (filters.isActive === true || filters.isActive === false) {
    where.isActive = filters.isActive;
  }

  if (filters.category) {
    where.category = filters.category;
  }

  if (filters.search) {
    where.OR = [
      { title: { contains: filters.search, mode: "insensitive" } },
      { slug: { contains: filters.search, mode: "insensitive" } },
      { category: { contains: filters.search, mode: "insensitive" } },
      { shortDescription: { contains: filters.search, mode: "insensitive" } },
      { description: { contains: filters.search, mode: "insensitive" } },
    ];
  }

  return where;
}

function buildOrderBy(
  sortBy: SortField,
  direction: "asc" | "desc"
): Prisma.ServiceOrderByWithRelationInput[] {
  switch (sortBy) {
    case "title":
      return [{ title: direction }, { sortOrder: "asc" }, { id: "asc" }];
    case "createdAt":
      return [{ createdAt: direction }, { id: "asc" }];
    case "updatedAt":
      return [{ updatedAt: direction }, { id: "asc" }];
    case "sortOrder":
    default:
      return [{ sortOrder: direction }, { title: "asc" }, { id: "asc" }];
  }
}

function buildPagination(
  total: number,
  page: number,
  pageSize: number
): PaginationMeta {
  const totalPages = Math.ceil(total / pageSize);

  return {
    page,
    pageSize,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1 && total > 0,
  };
}

function toJsonInput(
  value: Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue | null | undefined
): Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue {
  if (value === null || value === undefined) {
    return Prisma.DbNull;
  }

  return value;
}

function toCreateData(
  input: CreateServiceInput,
  slug: string,
  image?: { imageUrl: string; imagePublicId: string } | null,
): Prisma.ServiceCreateInput {
  return {
    title: input.title,
    slug,
    category: input.category,
    shortDescription: input.shortDescription,
    description: input.fullDescription,
    badgeLabel: input.badgeLabel ?? null,
    serviceInfo: toJsonInput(input.serviceInfo),
    deliverables: input.deliverables ?? [],
    imageUrl: image?.imageUrl ?? null,
    altText: input.altText ?? null,
    imagePublicId: image?.imagePublicId ?? null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  };
}

function toUpdateData(
  input: UpdateServiceInput,
  image?: { imageUrl: string | null; imagePublicId: string | null },
): Prisma.ServiceUpdateInput {
  const data: Prisma.ServiceUpdateInput = {};

  if ("title" in input) data.title = input.title;
  if ("category" in input) data.category = input.category;
  if ("shortDescription" in input)
    data.shortDescription = input.shortDescription;
  if ("fullDescription" in input) data.description = input.fullDescription;
  if ("badgeLabel" in input) data.badgeLabel = input.badgeLabel ?? null;
  if ("serviceInfo" in input)
    data.serviceInfo = toJsonInput(input.serviceInfo);
  if ("deliverables" in input) data.deliverables = input.deliverables ?? [];
  if ("altText" in input) data.altText = input.altText ?? null;
  if (image !== undefined) {
    data.imageUrl = image.imageUrl;
    data.imagePublicId = image.imagePublicId;
  }
  if ("sortOrder" in input) data.sortOrder = input.sortOrder;
  if ("isActive" in input) data.isActive = input.isActive;

  return data;
}

export async function listAdminServices(
  query: AdminServiceQuery
): Promise<ServiceListData<AdminService>> {
  const where = buildWhere(query);
  const orderBy = buildOrderBy(query.sortBy, query.sortDir);
  const skip = (query.page - 1) * query.pageSize;

  const [total, records] = await prisma.$transaction([
    prisma.service.count({ where }),
    prisma.service.findMany({
      where,
      orderBy,
      skip,
      take: query.pageSize,
      include: { _count: { select: { enquiries: true } } },
    }),
  ]);

  return {
    items: records.map((record) => toAdminService(record)),
    pagination: buildPagination(total, query.page, query.pageSize),
  };
}

export async function getAdminServiceById(id: string): Promise<AdminService> {
  const record = await prisma.service.findUnique({
    where: { id },
    include: { _count: { select: { enquiries: true } } },
  });

  if (!record) {
    throw new ServiceNotFoundError();
  }

  return toAdminService(record);
}

const SERVICE_WRITE_ISOLATION =
  Prisma.TransactionIsolationLevel.ReadCommitted;

class MediaLockSetChangedError extends Error {}

type LockedServiceRow = {
  id: string;
  imagePublicId: string | null;
  imageUrl: string | null;
};

function isConflictCode(code: unknown): boolean {
  return code === "P2034" || code === "40001" || code === "40P01";
}

function hasSerializableConflictCode(
  error: unknown,
  seen = new Set<object>(),
): boolean {
  if (typeof error !== "object" || error === null || seen.has(error)) {
    return false;
  }
  seen.add(error);

  const record = error as {
    code?: unknown;
    originalCode?: unknown;
    cause?: unknown;
    meta?: {
      code?: unknown;
      driverAdapterError?: {
        code?: unknown;
        originalCode?: unknown;
        cause?: unknown;
      };
    };
  };
  const adapter = record.meta?.driverAdapterError;
  return (
    [
      record.code,
      record.originalCode,
      record.meta?.code,
      adapter?.originalCode,
      adapter?.code,
    ].some(isConflictCode) ||
    hasSerializableConflictCode(record.cause, seen) ||
    hasSerializableConflictCode(adapter?.cause, seen)
  );
}

async function runServiceWriteTransaction<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; attempt <= MAX_SERIALIZABLE_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(run, {
        isolationLevel: SERVICE_WRITE_ISOLATION,
      });
    } catch (error) {
      const retryable =
        error instanceof MediaLockSetChangedError ||
        hasSerializableConflictCode(error);
      if (retryable && attempt < MAX_SERIALIZABLE_ATTEMPTS) {
        continue;
      }
      throw error;
    }
  }

  throw new ServiceMediaConflictError();
}

function mapServiceWriteError(error: unknown, slug?: string): never {
  if (isSlugUniqueViolation(error)) {
    throw new ServiceSlugConflictError(slug);
  }
  if (error instanceof ServiceError || error instanceof MediaAttachmentError) {
    throw error;
  }
  if (
    error instanceof MediaLockSetChangedError ||
    hasSerializableConflictCode(error)
  ) {
    throw new ServiceMediaConflictError(
      "Concurrent conflict while updating service media; retry in a fresh request",
    );
  }
  throw error;
}

async function resolveAttachedImage(
  tx: Prisma.TransactionClient,
  input: { imagePublicId: string; actorUserId: string },
): Promise<{ imageUrl: string; imagePublicId: string; id: string }> {
  const attached = await attachRegisteredMedia(tx, {
    fileId: input.imagePublicId,
    actorUserId: input.actorUserId,
    destination: "services",
    config: getImageKitMediaConfig(),
  });
  return {
    id: attached.id,
    imageUrl: attached.url,
    imagePublicId: attached.fileId,
  };
}

function compareAssetIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function buildCurrentImageClauses(
  existing: LockedServiceRow,
): Prisma.MediaAssetWhereInput[] {
  const clauses: Prisma.MediaAssetWhereInput[] = [];
  if (existing.imagePublicId !== null) {
    clauses.push({ fileId: existing.imagePublicId });
  }
  if (existing.imageUrl !== null) {
    clauses.push({ url: existing.imageUrl });
  }
  return clauses;
}

async function lockMediaCandidates(
  tx: Prisma.TransactionClient,
  existing: LockedServiceRow,
  requestedImageId: string | null,
): Promise<MediaAsset[]> {
  const currentClauses = buildCurrentImageClauses(existing);
  const lookupClauses: Prisma.MediaAssetWhereInput[] = [...currentClauses];
  if (requestedImageId !== null) {
    lookupClauses.push({ fileId: requestedImageId });
  }

  const initialCandidates = lookupClauses.length
    ? await tx.mediaAsset.findMany({
        where: { OR: lookupClauses },
        select: { id: true },
      })
    : [];
  const lockedIds = [
    ...new Set(initialCandidates.map((asset) => asset.id)),
  ].sort(compareAssetIds);

  for (const assetId of lockedIds) {
    await acquireMediaAssetAdvisoryLock(tx, assetId);
  }

  const oldAssets = currentClauses.length
    ? await tx.mediaAsset.findMany({
        where: { OR: currentClauses },
        orderBy: { id: "asc" },
      })
    : [];
  const requestedAsset =
    requestedImageId !== null
      ? await tx.mediaAsset.findUnique({
          where: { fileId: requestedImageId },
          select: { id: true },
        })
      : null;

  const lockedIdSet = new Set(lockedIds);
  const missingLock =
    oldAssets.some((asset) => !lockedIdSet.has(asset.id)) ||
    (requestedAsset !== null && !lockedIdSet.has(requestedAsset.id));
  if (missingLock) {
    throw new MediaLockSetChangedError();
  }

  return oldAssets;
}

async function releaseUnreferencedMedia(
  tx: Prisma.TransactionClient,
  assets: MediaAsset[],
  excludeAssetId: string | null,
): Promise<void> {
  for (const asset of assets) {
    if (
      asset.id === excludeAssetId ||
      asset.status !== "ATTACHED" ||
      asset.fileId === null ||
      asset.url === null ||
      asset.deletedAt !== null ||
      asset.deletionClaimId !== null ||
      asset.deletionClaimedAt !== null
    ) {
      continue;
    }

    const references = await verifyMediaReferences(tx, {
      fileId: asset.fileId,
      url: asset.url,
    });
    if (references.totalMatchingRecords !== 0) {
      continue;
    }

    const updated = await tx.mediaAsset.updateManyAndReturn({
      where: {
        id: asset.id,
        status: "ATTACHED",
        updatedAt: asset.updatedAt,
        fileId: asset.fileId,
        url: asset.url,
        deletedAt: null,
        deletionClaimId: null,
        deletionClaimedAt: null,
      },
      data: {
        status: "DELETE_PENDING",
        expiresAt: null,
      },
    });
    if (updated.length !== 1) {
      throw new ServiceMediaConflictError(
        "Service media changed concurrently; retry in a fresh request",
      );
    }
  }
}

export async function createAdminService(
  input: CreateServiceInput,
  actorUserId: string,
): Promise<AdminService> {
  const explicitSlug = input.slug;
  const requestedImageId =
    input.imagePublicId === undefined || input.imagePublicId === null
      ? null
      : input.imagePublicId;

  if (explicitSlug !== undefined) {
    try {
      const record = await runServiceWriteTransaction(async (tx) => {
        const image = requestedImageId
          ? await resolveAttachedImage(tx, {
              imagePublicId: requestedImageId,
              actorUserId,
            })
          : null;
        return tx.service.create({
          data: toCreateData(input, explicitSlug, image),
          include: { _count: { select: { enquiries: true } } },
        });
      });
      return toAdminService(record);
    } catch (error) {
      mapServiceWriteError(error, explicitSlug);
    }
  }

  const candidates = slugCandidates(generateServiceSlug(input.title));

  for (const slug of candidates) {
    try {
      const record = await runServiceWriteTransaction(async (tx) => {
        const existing = await tx.service.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (existing) {
          return null;
        }
        const image = requestedImageId
          ? await resolveAttachedImage(tx, {
              imagePublicId: requestedImageId,
              actorUserId,
            })
          : null;
        return tx.service.create({
          data: toCreateData(input, slug, image),
          include: { _count: { select: { enquiries: true } } },
        });
      });
      if (record === null) {
        continue;
      }
      return toAdminService(record);
    } catch (error) {
      if (isSlugUniqueViolation(error)) {
        continue;
      }
      mapServiceWriteError(error);
    }
  }

  throw new ServiceSlugConflictError();
}

export async function updateAdminService(
  id: string,
  input: UpdateServiceInput,
  actorUserId: string,
): Promise<AdminService> {
  try {
    const record = await runServiceWriteTransaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedServiceRow[]>`
        SELECT id, image_public_id AS "imagePublicId", image_url AS "imageUrl"
        FROM services
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      const existing = rows[0];

      if (!existing) {
        throw new ServiceNotFoundError();
      }

      const requestedImageId =
        "imagePublicId" in input && input.imagePublicId !== undefined
          ? input.imagePublicId
          : undefined;
      const currentPublicId = existing.imagePublicId ?? null;
      const imageChanges =
        requestedImageId !== undefined &&
        (requestedImageId === null
          ? existing.imagePublicId !== null || existing.imageUrl !== null
          : requestedImageId !== currentPublicId);

      if (!imageChanges) {
        return tx.service.update({
          where: { id },
          data: toUpdateData(input),
          include: { _count: { select: { enquiries: true } } },
        });
      }

      const oldAssets = await lockMediaCandidates(
        tx,
        existing,
        requestedImageId,
      );

      let image: { imageUrl: string | null; imagePublicId: string | null };
      let attachedAssetId: string | null = null;
      if (requestedImageId === null) {
        image = { imageUrl: null, imagePublicId: null };
      } else {
        const attached = await resolveAttachedImage(tx, {
          imagePublicId: requestedImageId,
          actorUserId,
        });
        image = {
          imageUrl: attached.imageUrl,
          imagePublicId: attached.imagePublicId,
        };
        attachedAssetId = attached.id;
      }

      const updated = await tx.service.update({
        where: { id },
        data: toUpdateData(input, image),
        include: { _count: { select: { enquiries: true } } },
      });

      await releaseUnreferencedMedia(tx, oldAssets, attachedAssetId);
      return updated;
    });

    return toAdminService(record);
  } catch (error) {
    mapServiceWriteError(error);
  }
}

export async function deleteAdminService(
  id: string
): Promise<AdminServiceDeleteData> {
  try {
    await runServiceWriteTransaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedServiceRow[]>`
        SELECT id, image_public_id AS "imagePublicId", image_url AS "imageUrl"
        FROM services
        WHERE id = ${id}::uuid
        FOR UPDATE
      `;
      const existing = rows[0];

      if (!existing) {
        throw new ServiceNotFoundError();
      }

      const enquiryCount = await tx.enquiry.count({ where: { serviceId: id } });
      if (enquiryCount > 0) {
        throw new ServiceHasEnquiriesError();
      }

      const oldAssets = await lockMediaCandidates(tx, existing, null);
      await tx.service.delete({ where: { id } });
      await releaseUnreferencedMedia(tx, oldAssets, null);
    });
  } catch (error) {
    if (error instanceof ServiceError || error instanceof MediaAttachmentError) {
      throw error;
    }
    const mapped = mapServiceDatabaseError(error);
    if (mapped !== error) {
      throw mapped;
    }
    if (isEnquiryForeignKeyViolation(error)) {
      throw new ServiceHasEnquiriesError();
    }
    mapServiceWriteError(error);
  }

  return { id, deleted: true };
}

export async function listPublicServices(
  query: PublicServiceQuery
): Promise<ServiceListData<PublicService>> {
  if (
    !PUBLIC_SERVICE_SORT_FIELDS.includes(
      query.sortBy as (typeof PUBLIC_SERVICE_SORT_FIELDS)[number]
    )
  ) {
    throw new ServiceValidationError("Unsupported public sort field");
  }

  const where = buildWhere({
    isActive: true,
    category: query.category,
    search: query.search,
  });
  const orderBy = buildOrderBy(query.sortBy, query.sortDir);
  const skip = (query.page - 1) * query.pageSize;

  const [total, records] = await prisma.$transaction([
    prisma.service.count({ where }),
    prisma.service.findMany({
      where,
      orderBy,
      skip,
      take: query.pageSize,
    }),
  ]);

  return {
    items: records.map((record) => toPublicService(record)),
    pagination: buildPagination(total, query.page, query.pageSize),
  };
}

export async function getPublicServiceBySlug(
  slug: string
): Promise<PublicService> {
  const record = await prisma.service.findFirst({
    where: { slug, isActive: true },
  });

  if (!record) {
    throw new ServiceNotFoundError();
  }

  return toPublicService(record);
}
