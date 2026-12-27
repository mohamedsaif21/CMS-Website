import {
  SERVICE_CTA_LABEL,
  type ServiceCategory,
  type ServiceInfoIcon,
} from "./constants";

export interface ServiceImage {
  src: string;
  alt: string;
}

export interface ServiceInfoItem {
  iconKey: ServiceInfoIcon;
  label: string;
}

export interface PublicService {
  id: string;
  slug: string;
  category: ServiceCategory;
  badgeLabel: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  image: ServiceImage;
  serviceInfo: ServiceInfoItem[];
  deliverables: string[];
  ctaLabel: typeof SERVICE_CTA_LABEL;
}

export interface AdminService extends PublicService {
  isActive: boolean;
  sortOrder: number;
  imagePublicId: string | null;
  createdAt: string;
  updatedAt: string;
  enquiryCount: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ServiceSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ServiceListData<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface ServiceValidationIssue {
  path: string;
  message: string;
}

export interface ServiceErrorResponse {
  success: false;
  message: string;
  code?: string;
  errors?: ServiceValidationIssue[];
}

export interface AdminServiceDeleteData {
  id: string;
  deleted: true;
}

export type AdminServiceResponse = ServiceSuccessResponse<AdminService>;
export type AdminServiceListResponse = ServiceSuccessResponse<
  ServiceListData<AdminService>
>;
export type AdminServiceDeleteResponse =
  ServiceSuccessResponse<AdminServiceDeleteData>;
export type PublicServiceResponse = ServiceSuccessResponse<PublicService>;
export type PublicServiceListResponse = ServiceSuccessResponse<
  ServiceListData<PublicService>
>;
