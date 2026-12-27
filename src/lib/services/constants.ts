export const SERVICE_CATEGORIES = [
  "Home Renovation",
  "Bathroom Renovation",
  "Kitchen Renovation",
  "Waterproofing",
  "Full House Renovation",
] as const;

export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export const SERVICE_INFO_ICONS = [
  "home",
  "layers",
  "shield",
  "wrench",
  "droplets",
  "ruler",
  "calendar",
] as const;

export type ServiceInfoIcon = (typeof SERVICE_INFO_ICONS)[number];

export const SERVICE_CTA_LABEL = "View Service" as const;

export const SERVICE_LIMITS = {
  titleMin: 2,
  titleMax: 120,
  slugMin: 3,
  slugMax: 80,
  badgeLabelMin: 1,
  badgeLabelMax: 40,
  shortDescriptionMin: 1,
  shortDescriptionMax: 240,
  fullDescriptionMin: 1,
  fullDescriptionMax: 4000,
  imageUrlMax: 2048,
  altTextMin: 1,
  altTextMax: 200,
  imagePublicIdMin: 1,
  imagePublicIdMax: 255,
  searchMax: 100,
  serviceInfoMax: 8,
  serviceInfoLabelMin: 1,
  serviceInfoLabelMax: 40,
  deliverablesMax: 12,
  deliverableMin: 1,
  deliverableMax: 120,
  sortOrderMax: 10000,
  adminPageSizeMax: 50,
  publicPageSizeMax: 20,
  defaultPageSize: 10,
  maxPage: 100000,
} as const;

export const SERVICE_SORT_FIELDS = [
  "sortOrder",
  "title",
  "createdAt",
  "updatedAt",
] as const;

export const PUBLIC_SERVICE_SORT_FIELDS = ["sortOrder", "title"] as const;

export const SERVICE_SORT_DIRECTIONS = ["asc", "desc"] as const;

export const ADMIN_SERVICE_ACTIVE_FILTERS = [
  "true",
  "false",
  "all",
] as const;
