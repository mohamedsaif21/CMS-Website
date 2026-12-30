import {
  SERVICE_CTA_LABEL,
  SERVICE_LIMITS,
  type ServiceCategory,
  type ServiceInfoIcon,
} from "./constants";
import { InvalidStoredServiceDataError } from "./errors";
import type {
  AdminService,
  PublicService,
  ServiceImage,
  ServiceInfoItem,
} from "./types";
import {
  deliverablesSchema,
  serviceCategorySchema,
  storedServiceImageUrlSchema,
  serviceInfoSchema,
} from "../../validations/service";

export const SERVICE_FALLBACK_IMAGE =
  "/images/admin-login-architecture.jpg" as const;

export interface ServiceRecord {
  id: string;
  title: string;
  slug: string;
  category: string;
  shortDescription: string;
  description: string;
  badgeLabel: string | null;
  serviceInfo: unknown;
  deliverables: string[] | null;
  imageUrl: string | null;
  altText: string | null;
  imagePublicId: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface AdminServiceRecord extends ServiceRecord {
  _count?: { enquiries: number } | null;
}

export function deriveShortDescription(description: string): string {
  const normalized = description.replace(/\s+/g, " ").trim();
  return normalized
    .split(".")[0]
    .trim()
    .slice(0, SERVICE_LIMITS.shortDescriptionMax)
    .trim();
}

function requireStoredCategory(value: string): ServiceCategory {
  const result = serviceCategorySchema.safeParse(value);
  if (!result.success) {
    throw new InvalidStoredServiceDataError();
  }
  return result.data;
}

function normalizeServiceInfo(value: unknown): ServiceInfoItem[] {
  if (value === null || value === undefined) {
    return [];
  }

  const result = serviceInfoSchema.safeParse(value);
  if (!result.success) {
    throw new InvalidStoredServiceDataError();
  }

  return result.data.map((item) => ({
    iconKey: item.iconKey as ServiceInfoIcon,
    label: item.label,
  }));
}

function normalizeDeliverables(value: string[] | null): string[] {
  if (value === null || value === undefined) {
    return [];
  }

  const result = deliverablesSchema.safeParse(value);
  if (!result.success) {
    throw new InvalidStoredServiceDataError();
  }

  return result.data;
}

function resolveImage(record: ServiceRecord): ServiceImage {
  const candidate = record.imageUrl?.trim();
  const verified =
    candidate !== undefined && candidate !== null
      ? storedServiceImageUrlSchema.safeParse(candidate)
      : null;

  return {
    src: verified?.success ? verified.data : SERVICE_FALLBACK_IMAGE,
    alt: record.altText?.trim() || record.title?.trim() || record.slug,
  };
}

export function toPublicService(record: ServiceRecord): PublicService {
  return {
    id: record.id,
    slug: record.slug,
    category: requireStoredCategory(record.category),
    badgeLabel: record.badgeLabel?.trim() ?? "",
    title: record.title.trim(),
    shortDescription:
      record.shortDescription?.trim() ||
      deriveShortDescription(record.description),
    fullDescription: record.description,
    image: resolveImage(record),
    serviceInfo: normalizeServiceInfo(record.serviceInfo),
    deliverables: normalizeDeliverables(record.deliverables),
    ctaLabel: SERVICE_CTA_LABEL,
  };
}

export function toAdminService(
  record: AdminServiceRecord,
  enquiryCount?: number
): AdminService {
  const resolvedCount =
    enquiryCount ?? record._count?.enquiries ?? 0;

  return {
    ...toPublicService(record),
    isActive: record.isActive,
    sortOrder: record.sortOrder,
    imagePublicId: record.imagePublicId,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
    enquiryCount: resolvedCount,
  };
}
