import { z } from "zod";
import {
  ADMIN_SERVICE_ACTIVE_FILTERS,
  SERVICE_CATEGORIES,
  SERVICE_INFO_ICONS,
  PUBLIC_SERVICE_SORT_FIELDS,
  SERVICE_LIMITS,
  SERVICE_SORT_DIRECTIONS,
  SERVICE_SORT_FIELDS,
} from "../lib/services/constants";

export const serviceCategorySchema = z.enum(SERVICE_CATEGORIES);

export const serviceInfoIconSchema = z.enum(SERVICE_INFO_ICONS);

export const serviceSlugSchema = z
  .string()
  .trim()
  .min(SERVICE_LIMITS.slugMin, "Slug must contain at least 3 characters")
  .max(SERVICE_LIMITS.slugMax, "Slug is too long")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug must be lowercase alphanumeric words separated by single hyphens"
  );

function isValidImageReference(value: string): boolean {
  if (/\s/.test(value) || /[\u0000-\u001f\u007f]/.test(value)) {
    return false;
  }

  if (value.startsWith("/")) {
    return !value.startsWith("//") && !value.includes("\\");
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export const storedServiceImageUrlSchema = z
  .string()
  .trim()
  .min(1, "Image URL cannot be empty")
  .max(SERVICE_LIMITS.imageUrlMax, "Image URL is too long")
  .refine(isValidImageReference, "Image URL must be an https:// URL or a root-relative path");

export const serviceInfoItemSchema = z
  .object({
    iconKey: serviceInfoIconSchema,
    label: z
      .string()
      .trim()
      .min(SERVICE_LIMITS.serviceInfoLabelMin, "Info label cannot be empty")
      .max(SERVICE_LIMITS.serviceInfoLabelMax, "Info label is too long"),
  })
  .strict();

export const serviceInfoSchema = z
  .array(serviceInfoItemSchema)
  .max(SERVICE_LIMITS.serviceInfoMax, "Too many service info items");

export const deliverablesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(SERVICE_LIMITS.deliverableMin, "Deliverable cannot be empty")
      .max(SERVICE_LIMITS.deliverableMax, "Deliverable is too long")
  )
  .max(SERVICE_LIMITS.deliverablesMax, "Too many deliverables");

const editableServiceFields = {
  title: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.titleMin, "Title must contain at least 2 characters")
    .max(SERVICE_LIMITS.titleMax, "Title is too long"),

  category: serviceCategorySchema,

  shortDescription: z
    .string()
    .trim()
    .min(
      SERVICE_LIMITS.shortDescriptionMin,
      "Short description is required"
    )
    .max(
      SERVICE_LIMITS.shortDescriptionMax,
      "Short description is too long"
    ),

  fullDescription: z
    .string()
    .trim()
    .min(
      SERVICE_LIMITS.fullDescriptionMin,
      "Full description is required"
    )
    .max(SERVICE_LIMITS.fullDescriptionMax, "Full description is too long"),

  badgeLabel: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.badgeLabelMin, "Badge label cannot be empty")
    .max(SERVICE_LIMITS.badgeLabelMax, "Badge label is too long")
    .nullable()
    .optional(),

  altText: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.altTextMin, "Alt text cannot be empty")
    .max(SERVICE_LIMITS.altTextMax, "Alt text is too long")
    .nullable()
    .optional(),

  imagePublicId: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.imagePublicIdMin, "Image public ID cannot be empty")
    .max(SERVICE_LIMITS.imagePublicIdMax, "Image public ID is too long")
    .nullable()
    .optional(),

  serviceInfo: serviceInfoSchema.nullable().optional(),

  deliverables: deliverablesSchema.optional(),

  sortOrder: z
    .number()
    .int("Sort order must be an integer")
    .nonnegative("Sort order cannot be negative")
    .max(SERVICE_LIMITS.sortOrderMax, "Sort order is too large"),

  isActive: z.boolean(),
};

export const createServiceSchema = z
  .object({
    ...editableServiceFields,
    slug: serviceSlugSchema.optional(),
    sortOrder: editableServiceFields.sortOrder.default(0),
    isActive: editableServiceFields.isActive.default(true),
  })
  .strict()
  .superRefine((data, ctx) => {
    if ("imageUrl" in (data as Record<string, unknown>)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["imageUrl"],
        message: "imageUrl is server-derived and cannot be supplied",
      });
    }
  });

export const updateServiceSchema = z
  .object(editableServiceFields)
  .partial()
  .strict()
  .superRefine((data, ctx) => {
    if ("imageUrl" in (data as Record<string, unknown>)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["imageUrl"],
        message: "imageUrl is server-derived and cannot be supplied",
      });
    }
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });

export const serviceIdParamSchema = z
  .object({
    id: z.uuid("Invalid service ID"),
  })
  .strict();

export const serviceSlugParamSchema = z
  .object({
    slug: serviceSlugSchema,
  })
  .strict();

function positiveIntQuery(max: number) {
  return z
    .preprocess(
      (value) => value,
      z
        .string()
        .regex(/^[1-9]\d*$/, "Must be a positive integer")
        .transform(Number)
        .pipe(z.number().int().min(1).max(max))
    );
}

const sharedQueryFields = {
  page: positiveIntQuery(SERVICE_LIMITS.maxPage).default(1),
  search: z
    .string()
    .trim()
    .min(1, "Search cannot be empty")
    .max(SERVICE_LIMITS.searchMax, "Search is too long")
    .optional(),
  category: serviceCategorySchema.optional(),
  sortBy: z.enum(SERVICE_SORT_FIELDS).default("sortOrder"),
  sortDir: z.enum(SERVICE_SORT_DIRECTIONS).default("asc"),
};

export const adminServiceQuerySchema = z
  .object({
    ...sharedQueryFields,
    pageSize: positiveIntQuery(SERVICE_LIMITS.adminPageSizeMax).default(
      SERVICE_LIMITS.defaultPageSize
    ),
    isActive: z
      .enum(ADMIN_SERVICE_ACTIVE_FILTERS)
      .default("all")
      .transform((value) =>
        value === "all" ? "all" : value === "true"
      ),
  })
  .strict();

export const publicServiceQuerySchema = z
  .object({
    ...sharedQueryFields,
    pageSize: positiveIntQuery(SERVICE_LIMITS.publicPageSizeMax).default(
      SERVICE_LIMITS.defaultPageSize
    ),
    sortBy: z.enum(PUBLIC_SERVICE_SORT_FIELDS).default("sortOrder"),
  })
  .strict();

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type ServiceIdParam = z.infer<typeof serviceIdParamSchema>;
export type ServiceSlugParam = z.infer<typeof serviceSlugParamSchema>;
export type AdminServiceQuery = z.infer<typeof adminServiceQuerySchema>;
export type PublicServiceQuery = z.infer<typeof publicServiceQuerySchema>;
export type ServiceInfoItemInput = z.infer<typeof serviceInfoItemSchema>;

function normalizeQuery(
  input: URLSearchParams | Record<string, string>
): Record<string, string> {
  if (input instanceof URLSearchParams) {
    const output: Record<string, string> = {};

    for (const [key, value] of input.entries()) {
      if (Object.prototype.hasOwnProperty.call(output, key)) {
        throw new Error(`Duplicate query parameter: ${key}`);
      }
      output[key] = value;
    }

    return output;
  }

  return input;
}

export function parseAdminServiceQuery(
  input: URLSearchParams | Record<string, string>
): AdminServiceQuery {
  return adminServiceQuerySchema.parse(normalizeQuery(input));
}

export function parsePublicServiceQuery(
  input: URLSearchParams | Record<string, string>
): PublicServiceQuery {
  return publicServiceQuerySchema.parse(normalizeQuery(input));
}

export function toValidationIssues(error: z.ZodError): Array<{
  path: string;
  message: string;
}> {
  return error.issues.map((issue) => ({
    path: issue.path.join(".") || "_root",
    message: issue.message,
  }));
}
