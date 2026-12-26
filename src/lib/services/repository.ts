import { randomUUID } from "node:crypto";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../db";
import {
  PUBLIC_SERVICE_SORT_FIELDS,
  SERVICE_LIMITS,
} from "./constants";
import {
  isEnquiryForeignKeyViolation,
  isSlugUniqueViolation,
  mapServiceDatabaseError,
  ServiceHasEnquiriesError,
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
  slug: string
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
    imageUrl: input.imageUrl ?? null,
    altText: input.altText ?? null,
    imagePublicId: input.imagePublicId ?? null,
    sortOrder: input.sortOrder,
    isActive: input.isActive,
  };
}

function toUpdateData(input: UpdateServiceInput): Prisma.ServiceUpdateInput {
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
  if ("imageUrl" in input) data.imageUrl = input.imageUrl ?? null;
  if ("altText" in input) data.altText = input.altText ?? null;
  if ("imagePublicId" in input)
    data.imagePublicId = input.imagePublicId ?? null;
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

export async function createAdminService(
  input: CreateServiceInput
): Promise<AdminService> {
  const explicitSlug = input.slug;

  if (explicitSlug !== undefined) {
    try {
      const record = await prisma.service.create({
        data: toCreateData(input, explicitSlug),
        include: { _count: { select: { enquiries: true } } },
      });
      return toAdminService(record);
    } catch (error) {
      if (isSlugUniqueViolation(error)) {
        throw new ServiceSlugConflictError(explicitSlug);
      }
      throw error;
    }
  }

  const candidates = slugCandidates(generateServiceSlug(input.title));
  const takenSlugs = new Set(
    (
      await prisma.service.findMany({
        where: { slug: { in: candidates } },
        select: { slug: true },
      })
    ).map((record) => record.slug)
  );

  for (const slug of candidates) {
    if (takenSlugs.has(slug)) {
      continue;
    }

    try {
      const record = await prisma.service.create({
        data: toCreateData(input, slug),
        include: { _count: { select: { enquiries: true } } },
      });
      return toAdminService(record);
    } catch (error) {
      if (isSlugUniqueViolation(error)) {
        takenSlugs.add(slug);
        continue;
      }
      throw error;
    }
  }

  throw new ServiceSlugConflictError();
}

export async function updateAdminService(
  id: string,
  input: UpdateServiceInput
): Promise<AdminService> {
  const existing = await prisma.service.findUnique({
    where: { id },
    select: { id: true },
  });

  if (!existing) {
    throw new ServiceNotFoundError();
  }

  const record = await prisma.service.update({
    where: { id },
    data: toUpdateData(input),
    include: { _count: { select: { enquiries: true } } },
  });

  return toAdminService(record);
}

export async function deleteAdminService(
  id: string
): Promise<AdminServiceDeleteData> {
  const existing = await prisma.service.findUnique({
    where: { id },
    select: { id: true, _count: { select: { enquiries: true } } },
  });

  if (!existing) {
    throw new ServiceNotFoundError();
  }

  if (existing._count.enquiries > 0) {
    throw new ServiceHasEnquiriesError();
  }

  try {
    await prisma.service.delete({ where: { id } });
  } catch (error) {
    const mapped = mapServiceDatabaseError(error);
    if (mapped !== error) {
      throw mapped;
    }
    if (isEnquiryForeignKeyViolation(error)) {
      throw new ServiceHasEnquiriesError();
    }
    throw error;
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
