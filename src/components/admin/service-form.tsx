"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Dialog } from "@base-ui/react/dialog";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type FieldPath,
} from "react-hook-form";
import { z } from "zod";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Droplets,
  Home,
  ImageIcon,
  ImageOff,
  Layers,
  Loader2,
  Lock,
  Plus,
  Ruler,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  SERVICE_CATEGORIES,
  SERVICE_INFO_ICONS,
  SERVICE_LIMITS,
  type ServiceCategory,
  type ServiceInfoIcon,
} from "@/lib/services/constants";
import type {
  AdminService,
  AdminServiceResponse,
  ServiceErrorResponse,
} from "@/lib/services/types";
import {
  createServiceSchema,
  serviceCategorySchema,
  serviceInfoIconSchema,
  serviceSlugSchema,
  updateServiceSchema,
} from "@/validations/service";

// Matches SERVICE_FALLBACK_IMAGE in src/lib/services/serializer.ts without
// pulling server-only Prisma imports into the client bundle.
const FALLBACK_IMAGE_PATH = "/images/admin-login-architecture.jpg";

const SERVICE_INFO_ICON_META: Record<
  ServiceInfoIcon,
  { label: string; icon: LucideIcon }
> = {
  home: { label: "Home", icon: Home },
  layers: { label: "Layers", icon: Layers },
  shield: { label: "Shield", icon: Shield },
  wrench: { label: "Wrench", icon: Wrench },
  droplets: { label: "Droplets", icon: Droplets },
  ruler: { label: "Ruler", icon: Ruler },
  calendar: { label: "Calendar", icon: Calendar },
};

const serviceFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(
      SERVICE_LIMITS.titleMin,
      `Title must contain at least ${SERVICE_LIMITS.titleMin} characters`
    )
    .max(
      SERVICE_LIMITS.titleMax,
      `Title must be ${SERVICE_LIMITS.titleMax} characters or fewer`
    ),
  category: serviceCategorySchema,
  slug: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || serviceSlugSchema.safeParse(value).success,
      `Use lowercase letters, numbers, and single hyphens (${SERVICE_LIMITS.slugMin}–${SERVICE_LIMITS.slugMax} characters)`
    ),
  badgeLabel: z
    .string()
    .trim()
    .max(
      SERVICE_LIMITS.badgeLabelMax,
      `Badge label must be ${SERVICE_LIMITS.badgeLabelMax} characters or fewer`
    ),
  shortDescription: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.shortDescriptionMin, "Short description is required")
    .max(
      SERVICE_LIMITS.shortDescriptionMax,
      `Short description must be ${SERVICE_LIMITS.shortDescriptionMax} characters or fewer`
    ),
  fullDescription: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.fullDescriptionMin, "Full description is required")
    .max(
      SERVICE_LIMITS.fullDescriptionMax,
      `Full description must be ${SERVICE_LIMITS.fullDescriptionMax} characters or fewer`
    ),
  altText: z
    .string()
    .trim()
    .max(
      SERVICE_LIMITS.altTextMax,
      `Alternative text must be ${SERVICE_LIMITS.altTextMax} characters or fewer`
    ),
  serviceInfo: z
    .array(
      z.object({
        iconKey: serviceInfoIconSchema,
        label: z
          .string()
          .trim()
          .min(
            SERVICE_LIMITS.serviceInfoLabelMin,
            "Highlight label cannot be empty"
          )
          .max(
            SERVICE_LIMITS.serviceInfoLabelMax,
            `Highlight label must be ${SERVICE_LIMITS.serviceInfoLabelMax} characters or fewer`
          ),
      })
    )
    .max(
      SERVICE_LIMITS.serviceInfoMax,
      `Maximum ${SERVICE_LIMITS.serviceInfoMax} highlights allowed`
    ),
  deliverables: z
    .array(
      z.object({
        value: z
          .string()
          .trim()
          .min(SERVICE_LIMITS.deliverableMin, "Deliverable cannot be empty")
          .max(
            SERVICE_LIMITS.deliverableMax,
            `Deliverable must be ${SERVICE_LIMITS.deliverableMax} characters or fewer`
          ),
      })
    )
    .max(
      SERVICE_LIMITS.deliverablesMax,
      `Maximum ${SERVICE_LIMITS.deliverablesMax} deliverables allowed`
    ),
  sortOrder: z
    .string()
    .trim()
    .min(1, "Display order is required")
    .regex(/^\d+$/, "Display order must be a whole number (0 or greater)")
    .refine(
      (value) => Number(value) <= SERVICE_LIMITS.sortOrderMax,
      `Display order cannot exceed ${SERVICE_LIMITS.sortOrderMax}`
    ),
  isActive: z.boolean(),
});

type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export interface ServiceFormProps {
  mode: "create" | "edit";
  initialService?: AdminService;
}

function getDefaultValues(service?: AdminService): ServiceFormValues {
  if (!service) {
    return {
      title: "",
      category: SERVICE_CATEGORIES[0],
      slug: "",
      badgeLabel: "",
      shortDescription: "",
      fullDescription: "",
      altText: "",
      serviceInfo: [],
      deliverables: [],
      sortOrder: "0",
      isActive: true,
    };
  }

  // Only prefill altText if it differs from the serializer fallback (title/slug)
  // or keep the exact stored value provided by the API response.
  return {
    title: service.title,
    category: service.category,
    slug: service.slug,
    badgeLabel: service.badgeLabel ?? "",
    shortDescription: service.shortDescription,
    fullDescription: service.fullDescription,
    altText: service.image.alt ?? "",
    serviceInfo: service.serviceInfo.map((item) => ({
      iconKey: item.iconKey,
      label: item.label,
    })),
    deliverables: service.deliverables.map((value) => ({ value })),
    sortOrder: String(service.sortOrder),
    isActive: service.isActive,
  };
}

function mapServerPathToField(
  path: string
): FieldPath<ServiceFormValues> | null {
  if (path === "title") return "title";
  if (path === "category") return "category";
  if (path === "slug") return "slug";
  if (path === "badgeLabel") return "badgeLabel";
  if (path === "shortDescription") return "shortDescription";
  if (path === "fullDescription") return "fullDescription";
  if (path === "altText") return "altText";
  if (path === "sortOrder") return "sortOrder";
  if (path === "isActive") return "isActive";

  const infoMatch = /^serviceInfo\.(\d+)\.(iconKey|label)$/.exec(path);
  if (infoMatch) {
    return `serviceInfo.${Number(infoMatch[1])}.${infoMatch[2]}` as FieldPath<ServiceFormValues>;
  }

  const deliverableMatch = /^deliverables\.(\d+)$/.exec(path);
  if (deliverableMatch) {
    return `deliverables.${Number(deliverableMatch[1])}.value` as FieldPath<ServiceFormValues>;
  }

  return null;
}

function isExternalImageUrl(src: string): boolean {
  return src.startsWith("https://");
}

function CharacterCounter({
  current,
  max,
}: {
  current: number;
  max: number;
}) {
  const overLimit = current > max;
  return (
    <span
      className={cn(
        "text-[0.6875rem] tabular-nums",
        overLimit ? "font-medium text-red-600" : "text-neutral-400"
      )}
    >
      {current} / {max}
    </span>
  );
}

export function ServiceForm({ mode, initialService }: ServiceFormProps) {
  const isEdit = mode === "edit";
  const router = useRouter();
  const baseId = useId();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [missingRecordError, setMissingRecordError] = useState(false);
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<
    string | null
  >(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [hasSaved, setHasSaved] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const isSubmittingRef = useRef(false);
  const redirectTimerRef = useRef<number | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    mode: "onTouched",
    defaultValues: getDefaultValues(initialService),
  });

  const {
    fields: serviceInfoFields,
    append: appendServiceInfo,
    remove: removeServiceInfo,
  } = useFieldArray({
    control,
    name: "serviceInfo",
  });

  const {
    fields: deliverableFields,
    append: appendDeliverable,
    remove: removeDeliverable,
  } = useFieldArray({
    control,
    name: "deliverables",
  });

  const titleValue = useWatch({ control, name: "title" }) ?? "";
  const slugValue = useWatch({ control, name: "slug" }) ?? "";
  const badgeLabelValue = useWatch({ control, name: "badgeLabel" }) ?? "";
  const shortDescriptionValue =
    useWatch({ control, name: "shortDescription" }) ?? "";
  const fullDescriptionValue =
    useWatch({ control, name: "fullDescription" }) ?? "";
  const altTextValue = useWatch({ control, name: "altText" }) ?? "";
  const isActiveValue = useWatch({ control, name: "isActive" }) ?? true;
  const watchedDeliverables = useWatch({ control, name: "deliverables" }) ?? [];

  const isLocked = isSubmitting || hasSaved || Boolean(sessionExpiredMessage);
  const hasUnsavedChanges = isDirty && !hasSaved && !sessionExpiredMessage;

  // Clean up any pending redirect timer on unmount.
  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // Warn before closing or refreshing the browser tab with unsaved edits.
  useEffect(() => {
    if (!hasUnsavedChanges) {
      return;
    }

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasUnsavedChanges]);

  const handleLeaveAttempt = () => {
    if (isLocked && !hasSaved) {
      return;
    }

    if (hasUnsavedChanges) {
      setDiscardDialogOpen(true);
      return;
    }

    router.push("/admin/services");
  };

  const handleConfirmDiscard = () => {
    setDiscardDialogOpen(false);
    router.push("/admin/services");
  };

  const handleSessionExpired = (message: string) => {
    setSessionExpiredMessage(message);
    window.location.replace("/admin/login");
  };

  const onSubmit = async (values: ServiceFormValues) => {
    if (isSubmittingRef.current || hasSaved) {
      return;
    }

    if (isEdit && !initialService) {
      setSubmitError("Service record is unavailable. Please reload the page.");
      return;
    }

    isSubmittingRef.current = true;
    setSubmitError(null);
    setMissingRecordError(false);

    const trimmedTitle = values.title.trim();
    const trimmedSlug = values.slug.trim();
    const trimmedBadge = values.badgeLabel.trim();
    const trimmedShort = values.shortDescription.trim();
    const trimmedFull = values.fullDescription.trim();
    const trimmedAlt = values.altText.trim();
    const parsedSortOrder = Number(values.sortOrder.trim());
    const serviceInfo = values.serviceInfo.map((item) => ({
      iconKey: item.iconKey,
      label: item.label.trim(),
    }));
    const deliverables = values.deliverables.map((item) => item.value.trim());

    // Never submit imageUrl or imagePublicId so existing image metadata is
    // preserved and fallback preview paths are never persisted.
    let requestBody: unknown;

    if (isEdit) {
      const candidatePayload = {
        title: trimmedTitle,
        category: values.category,
        shortDescription: trimmedShort,
        fullDescription: trimmedFull,
        badgeLabel: trimmedBadge.length > 0 ? trimmedBadge : null,
        altText: trimmedAlt.length > 0 ? trimmedAlt : null,
        serviceInfo,
        deliverables,
        sortOrder: parsedSortOrder,
        isActive: values.isActive,
      };

      const validation = updateServiceSchema.safeParse(candidatePayload);
      if (!validation.success) {
        validation.error.issues.forEach((issue) => {
          const target = mapServerPathToField(issue.path.join("."));
          if (target) {
            setError(target, { message: issue.message });
          }
        });
        setSubmitError("Please review the highlighted fields and try again.");
        isSubmittingRef.current = false;
        return;
      }

      requestBody = validation.data;
    } else {
      const candidatePayload: Record<string, unknown> = {
        title: trimmedTitle,
        category: values.category,
        shortDescription: trimmedShort,
        fullDescription: trimmedFull,
        serviceInfo,
        deliverables,
        sortOrder: parsedSortOrder,
        isActive: values.isActive,
      };

      if (trimmedSlug.length > 0) {
        candidatePayload.slug = trimmedSlug;
      }
      if (trimmedBadge.length > 0) {
        candidatePayload.badgeLabel = trimmedBadge;
      }
      if (trimmedAlt.length > 0) {
        candidatePayload.altText = trimmedAlt;
      }

      const validation = createServiceSchema.safeParse(candidatePayload);
      if (!validation.success) {
        validation.error.issues.forEach((issue) => {
          const target = mapServerPathToField(issue.path.join("."));
          if (target) {
            setError(target, { message: issue.message });
          }
        });
        setSubmitError("Please review the highlighted fields and try again.");
        isSubmittingRef.current = false;
        return;
      }

      requestBody = validation.data;
    }

    const endpoint = isEdit
      ? `/api/admin/services/${encodeURIComponent(initialService!.id)}`
      : "/api/admin/services";

    try {
      const response = await fetch(endpoint, {
        method: isEdit ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        cache: "no-store",
        credentials: "same-origin",
        body: JSON.stringify(requestBody),
      });

      if (response.status === 401 || response.status === 403) {
        handleSessionExpired(
          response.status === 401
            ? "Your administrator session has expired."
            : "Your administrator account no longer has access."
        );
        return;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        setSubmitError("Received an invalid response from the server.");
        isSubmittingRef.current = false;
        return;
      }

      if (!response.ok) {
        const errPayload = (payload ?? {}) as Partial<ServiceErrorResponse>;

        if (response.status === 404 || errPayload.code === "SERVICE_NOT_FOUND") {
          setMissingRecordError(true);
          setSubmitError(
            "This service could not be found. It may have been deleted."
          );
          isSubmittingRef.current = false;
          return;
        }

        if (response.status === 409 && errPayload.code === "SLUG_CONFLICT") {
          const conflictMessage =
            errPayload.message || "This slug is already in use.";
          setError("slug", { message: conflictMessage });
          setSubmitError(conflictMessage);
          isSubmittingRef.current = false;
          return;
        }

        if (
          response.status === 400 &&
          Array.isArray(errPayload.errors) &&
          errPayload.errors.length > 0
        ) {
          let mappedAny = false;
          for (const issue of errPayload.errors) {
            const target = mapServerPathToField(issue.path);
            if (target) {
              setError(target, { message: issue.message });
              mappedAny = true;
            }
          }
          setSubmitError(
            mappedAny
              ? "Please review the highlighted fields and try again."
              : errPayload.message || "Validation failed."
          );
          isSubmittingRef.current = false;
          return;
        }

        setSubmitError(
          errPayload.message || "Unable to save service. Please try again."
        );
        isSubmittingRef.current = false;
        return;
      }

      const savedResponse = payload as Partial<AdminServiceResponse>;
      if (savedResponse.success === true && savedResponse.data) {
        reset(getDefaultValues(savedResponse.data));
      } else {
        reset(values);
      }

      setHasSaved(true);
      setSuccessMessage(
        isEdit
          ? "Service updated successfully. Redirecting to Services…"
          : "Service created successfully. Redirecting to Services…"
      );

      redirectTimerRef.current = window.setTimeout(() => {
        router.push("/admin/services");
        router.refresh();
      }, 650);
    } catch {
      setSubmitError(
        "Unable to reach the server right now. Please try again."
      );
      isSubmittingRef.current = false;
    }
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (isSubmittingRef.current || hasSaved) {
      return;
    }

    void handleSubmit(onSubmit)(event);
  };

  if (sessionExpiredMessage) {
    return (
      <section
        role="alert"
        aria-live="assertive"
        className="rounded-xl border border-amber-200 bg-amber-50/70 p-8 text-center"
      >
        <div
          className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-amber-200 bg-white text-amber-700"
          aria-hidden="true"
        >
          <ShieldAlert className="size-5" />
        </div>
        <h2 className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
          Session expired
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-700">
          {sessionExpiredMessage} Redirecting you to the administrator sign-in
          page…
        </p>
        <Link
          href="/admin/login"
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-5 h-10 rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white hover:bg-neutral-800"
          )}
        >
          Sign in again
        </Link>
      </section>
    );
  }

  const existingImageSrc = isEdit ? initialService?.image.src ?? null : null;
  const isUsingFallbackPreview = existingImageSrc === FALLBACK_IMAGE_PATH;

  return (
    <div className="space-y-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400">
      {/* Page Header */}
      <section
        aria-labelledby={`${baseId}-heading`}
        className="space-y-4 border-b border-neutral-200/80 pb-6"
      >
        <button
          type="button"
          onClick={handleLeaveAttempt}
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-neutral-600 transition-colors duration-150 outline-none hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Services</span>
        </button>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-[0.75rem] font-medium tracking-[0.08em] text-neutral-500 uppercase">
              Services Management
            </p>
            <h1
              id={`${baseId}-heading`}
              className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-neutral-950 sm:text-[2rem]"
            >
              {isEdit ? "Edit Service" : "Add Service"}
            </h1>
            <p className="max-w-2xl text-sm leading-6 text-neutral-600">
              {isEdit
                ? "Update content, ordering, highlights, deliverables, and website visibility for this service."
                : "Create a new construction service entry for the Kavis Construction website."}
            </p>
          </div>

          {hasUnsavedChanges ? (
            <span className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
              <span
                className="size-1.5 rounded-full bg-amber-600"
                aria-hidden="true"
              />
              Unsaved changes
            </span>
          ) : null}
        </div>
      </section>

      {/* Feedback Banners */}
      {successMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/85 px-4 py-3.5 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2
              className="size-4 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <span className="font-medium">{successMessage}</span>
          </div>
          <Link
            href="/admin/services"
            className="text-xs font-semibold underline underline-offset-2 hover:text-emerald-950"
          >
            Go to Services
          </Link>
        </div>
      ) : null}

      {submitError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/85 px-4 py-3.5 text-sm text-red-900"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0 text-red-700"
              aria-hidden="true"
            />
            <span>{submitError}</span>
          </div>
          {missingRecordError ? (
            <Link
              href="/admin/services"
              className="text-xs font-semibold underline underline-offset-2 hover:text-red-950"
            >
              Back to Services
            </Link>
          ) : null}
        </div>
      ) : null}

      <form
        onSubmit={handleFormSubmit}
        noValidate
        aria-busy={isSubmitting}
        className="space-y-6"
      >
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Primary Column */}
          <div className="space-y-6 xl:col-span-8">
            {/* Basic Information */}
            <section
              aria-labelledby={`${baseId}-basic-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="border-b border-neutral-100 px-5 py-4 sm:px-6">
                <h2
                  id={`${baseId}-basic-heading`}
                  className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                >
                  Basic information
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-neutral-500">
                  Core identity, category classification, URL slug, and optional
                  badge label.
                </p>
              </header>

              <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-2 sm:p-6">
                {/* Title */}
                <div className="space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-title`}>
                      Title <span className="text-red-600">*</span>
                    </Label>
                    <CharacterCounter
                      current={titleValue.trim().length}
                      max={SERVICE_LIMITS.titleMax}
                    />
                  </div>
                  <Input
                    id={`${baseId}-title`}
                    placeholder="e.g., Full House Renovation"
                    maxLength={SERVICE_LIMITS.titleMax}
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.title)}
                    aria-describedby={
                      errors.title ? `${baseId}-title-error` : undefined
                    }
                    className="h-10 border-neutral-200 bg-white"
                    {...register("title")}
                  />
                  {errors.title?.message ? (
                    <p
                      id={`${baseId}-title-error`}
                      role="alert"
                      className="text-xs text-red-600"
                    >
                      {errors.title.message}
                    </p>
                  ) : null}
                </div>

                {/* Category */}
                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-category`}>
                    Category <span className="text-red-600">*</span>
                  </Label>
                  <Controller
                    control={control}
                    name="category"
                    render={({ field }) => (
                      <Select
                        value={field.value}
                        disabled={isLocked}
                        onValueChange={(value) => {
                          if (value) {
                            field.onChange(value as ServiceCategory);
                          }
                        }}
                      >
                        <SelectTrigger
                          id={`${baseId}-category`}
                          aria-invalid={Boolean(errors.category)}
                        >
                          <SelectValue>
                            {(value: ServiceCategory) => value}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {SERVICE_CATEGORIES.map((categoryOption) => (
                            <SelectItem
                              key={categoryOption}
                              value={categoryOption}
                            >
                              {categoryOption}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.category?.message ? (
                    <p role="alert" className="text-xs text-red-600">
                      {errors.category.message}
                    </p>
                  ) : null}
                </div>

                {/* Badge Label */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-badge`}>Badge label</Label>
                    <CharacterCounter
                      current={badgeLabelValue.trim().length}
                      max={SERVICE_LIMITS.badgeLabelMax}
                    />
                  </div>
                  <Input
                    id={`${baseId}-badge`}
                    placeholder="Optional (e.g., Popular)"
                    maxLength={SERVICE_LIMITS.badgeLabelMax}
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.badgeLabel)}
                    aria-describedby={
                      errors.badgeLabel ? `${baseId}-badge-error` : undefined
                    }
                    className="h-10 border-neutral-200 bg-white"
                    {...register("badgeLabel")}
                  />
                  {errors.badgeLabel?.message ? (
                    <p
                      id={`${baseId}-badge-error`}
                      role="alert"
                      className="text-xs text-red-600"
                    >
                      {errors.badgeLabel.message}
                    </p>
                  ) : null}
                </div>

                {/* Slug */}
                <div className="space-y-2 sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-slug`}>
                      URL slug
                      {isEdit ? (
                        <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 text-[0.625rem] font-medium tracking-[0.04em] text-neutral-600 uppercase">
                          <Lock className="size-2.5" aria-hidden="true" />
                          Immutable
                        </span>
                      ) : (
                        <span className="text-xs font-normal text-neutral-400">
                          (optional)
                        </span>
                      )}
                    </Label>
                    {!isEdit ? (
                      <CharacterCounter
                        current={slugValue.trim().length}
                        max={SERVICE_LIMITS.slugMax}
                      />
                    ) : null}
                  </div>
                  <Input
                    id={`${baseId}-slug`}
                    placeholder={
                      isEdit ? undefined : "Auto-generated from title if blank"
                    }
                    maxLength={SERVICE_LIMITS.slugMax}
                    readOnly={isEdit}
                    disabled={isEdit || isLocked}
                    aria-readonly={isEdit}
                    aria-invalid={Boolean(errors.slug)}
                    aria-describedby={`${baseId}-slug-help`}
                    className={cn(
                      "h-10 font-mono text-[0.8125rem]",
                      isEdit
                        ? "border-neutral-200 bg-neutral-50 text-neutral-600"
                        : "border-neutral-200 bg-white"
                    )}
                    {...register("slug")}
                  />
                  <p
                    id={`${baseId}-slug-help`}
                    className="text-xs leading-5 text-neutral-500"
                  >
                    {isEdit
                      ? "Slugs are locked after creation to preserve existing URLs and links."
                      : "Leave empty to auto-generate a unique slug from the service title. Use lowercase letters, numbers, and single hyphens."}
                  </p>
                  {errors.slug?.message ? (
                    <p role="alert" className="text-xs text-red-600">
                      {errors.slug.message}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Descriptions */}
            <section
              aria-labelledby={`${baseId}-descriptions-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="border-b border-neutral-100 px-5 py-4 sm:px-6">
                <h2
                  id={`${baseId}-descriptions-heading`}
                  className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                >
                  Descriptions
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-neutral-500">
                  Write a concise listing summary and a complete service
                  overview for website visitors.
                </p>
              </header>

              <div className="space-y-5 p-5 sm:p-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-short-description`}>
                      Short description <span className="text-red-600">*</span>
                    </Label>
                    <CharacterCounter
                      current={shortDescriptionValue.trim().length}
                      max={SERVICE_LIMITS.shortDescriptionMax}
                    />
                  </div>
                  <Textarea
                    id={`${baseId}-short-description`}
                    rows={3}
                    maxLength={SERVICE_LIMITS.shortDescriptionMax}
                    placeholder="Concise summary shown on service cards and listings."
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.shortDescription)}
                    aria-describedby={
                      errors.shortDescription
                        ? `${baseId}-short-description-error`
                        : undefined
                    }
                    className="min-h-[88px] resize-y border-neutral-200 bg-white"
                    {...register("shortDescription")}
                  />
                  {errors.shortDescription?.message ? (
                    <p
                      id={`${baseId}-short-description-error`}
                      role="alert"
                      className="text-xs text-red-600"
                    >
                      {errors.shortDescription.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-full-description`}>
                      Full description <span className="text-red-600">*</span>
                    </Label>
                    <CharacterCounter
                      current={fullDescriptionValue.trim().length}
                      max={SERVICE_LIMITS.fullDescriptionMax}
                    />
                  </div>
                  <Textarea
                    id={`${baseId}-full-description`}
                    rows={7}
                    maxLength={SERVICE_LIMITS.fullDescriptionMax}
                    placeholder="Detailed explanation of scope, craftsmanship, materials, and process."
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.fullDescription)}
                    aria-describedby={
                      errors.fullDescription
                        ? `${baseId}-full-description-error`
                        : undefined
                    }
                    className="min-h-[168px] resize-y border-neutral-200 bg-white"
                    {...register("fullDescription")}
                  />
                  {errors.fullDescription?.message ? (
                    <p
                      id={`${baseId}-full-description-error`}
                      role="alert"
                      className="text-xs text-red-600"
                    >
                      {errors.fullDescription.message}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Dynamic Service Highlights */}
            <section
              aria-labelledby={`${baseId}-highlights-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4 sm:px-6">
                <div className="space-y-0.5">
                  <h2
                    id={`${baseId}-highlights-heading`}
                    className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                  >
                    Service highlights
                  </h2>
                  <p className="text-xs leading-5 text-neutral-500">
                    Add up to {SERVICE_LIMITS.serviceInfoMax} key facts paired
                    with supported icons.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-neutral-500 tabular-nums">
                    {serviceInfoFields.length} / {SERVICE_LIMITS.serviceInfoMax}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      isLocked ||
                      serviceInfoFields.length >= SERVICE_LIMITS.serviceInfoMax
                    }
                    onClick={() =>
                      appendServiceInfo({ iconKey: "home", label: "" })
                    }
                    className="h-8 rounded-lg border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-900 hover:bg-neutral-50"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Add highlight</span>
                  </Button>
                </div>
              </header>

              <div className="p-5 sm:p-6">
                {serviceInfoFields.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50/50 px-4 py-6 text-center text-xs text-neutral-500">
                    No highlights added yet. Click &ldquo;Add highlight&rdquo;
                    to include quick visual details like timelines or warranties.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {serviceInfoFields.map((fieldItem, index) => {
                      const rowError = errors.serviceInfo?.[index];

                      return (
                        <li
                          key={fieldItem.id}
                          className="rounded-lg border border-neutral-200/80 bg-neutral-50/40 p-3.5"
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                            <div className="sm:w-44 sm:shrink-0">
                              <Label
                                htmlFor={`${baseId}-info-icon-${index}`}
                                className="sr-only"
                              >
                                Highlight {index + 1} icon
                              </Label>
                              <Controller
                                control={control}
                                name={`serviceInfo.${index}.iconKey`}
                                render={({ field }) => {
                                  const CurrentIcon =
                                    SERVICE_INFO_ICON_META[field.value]?.icon ??
                                    Home;
                                  return (
                                    <Select
                                      value={field.value}
                                      disabled={isLocked}
                                      onValueChange={(value) => {
                                        if (value) {
                                          field.onChange(
                                            value as ServiceInfoIcon
                                          );
                                        }
                                      }}
                                    >
                                      <SelectTrigger
                                        id={`${baseId}-info-icon-${index}`}
                                        className="h-10 bg-white"
                                      >
                                        <span className="flex min-w-0 items-center gap-2">
                                          <CurrentIcon
                                            className="size-4 shrink-0 text-neutral-600"
                                            aria-hidden="true"
                                          />
                                          <SelectValue>
                                            {(value: ServiceInfoIcon) =>
                                              SERVICE_INFO_ICON_META[value]
                                                ?.label ?? value
                                            }
                                          </SelectValue>
                                        </span>
                                      </SelectTrigger>
                                      <SelectContent>
                                        {SERVICE_INFO_ICONS.map((iconKey) => {
                                          const meta =
                                            SERVICE_INFO_ICON_META[iconKey];
                                          const OptionIcon = meta.icon;
                                          return (
                                            <SelectItem
                                              key={iconKey}
                                              value={iconKey}
                                            >
                                              <span className="flex items-center gap-2">
                                                <OptionIcon
                                                  className="size-4 text-neutral-600"
                                                  aria-hidden="true"
                                                />
                                                <span>{meta.label}</span>
                                              </span>
                                            </SelectItem>
                                          );
                                        })}
                                      </SelectContent>
                                    </Select>
                                  );
                                }}
                              />
                            </div>

                            <div className="min-w-0 flex-1 space-y-1.5">
                              <Label
                                htmlFor={`${baseId}-info-label-${index}`}
                                className="sr-only"
                              >
                                Highlight {index + 1} label
                              </Label>
                              <Input
                                id={`${baseId}-info-label-${index}`}
                                placeholder="e.g., 5-Year Waterproofing Warranty"
                                maxLength={SERVICE_LIMITS.serviceInfoLabelMax}
                                disabled={isLocked}
                                aria-invalid={Boolean(rowError?.label)}
                                className="h-10 border-neutral-200 bg-white"
                                {...register(`serviceInfo.${index}.label`)}
                              />
                              {rowError?.label?.message ? (
                                <p role="alert" className="text-xs text-red-600">
                                  {rowError.label.message}
                                </p>
                              ) : null}
                            </div>

                            <button
                              type="button"
                              disabled={isLocked}
                              onClick={() => removeServiceInfo(index)}
                              aria-label={`Remove highlight ${index + 1}`}
                              className="inline-flex size-10 shrink-0 items-center justify-center self-end rounded-lg border border-transparent text-neutral-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-red-600/20 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 sm:self-auto"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            {/* Dynamic Deliverables */}
            <section
              aria-labelledby={`${baseId}-deliverables-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 px-5 py-4 sm:px-6">
                <div className="space-y-0.5">
                  <h2
                    id={`${baseId}-deliverables-heading`}
                    className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                  >
                    Deliverables
                  </h2>
                  <p className="text-xs leading-5 text-neutral-500">
                    Outline up to {SERVICE_LIMITS.deliverablesMax} specific
                    items included with this service.
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-neutral-500 tabular-nums">
                    {deliverableFields.length} /{" "}
                    {SERVICE_LIMITS.deliverablesMax}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={
                      isLocked ||
                      deliverableFields.length >= SERVICE_LIMITS.deliverablesMax
                    }
                    onClick={() => appendDeliverable({ value: "" })}
                    className="h-8 rounded-lg border-neutral-200 bg-white px-3 text-xs font-medium text-neutral-900 hover:bg-neutral-50"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Add deliverable</span>
                  </Button>
                </div>
              </header>

              <div className="p-5 sm:p-6">
                {deliverableFields.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-neutral-200 bg-neutral-50/50 px-4 py-6 text-center text-xs text-neutral-500">
                    No deliverables added yet. Click &ldquo;Add
                    deliverable&rdquo; to list what clients receive.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {deliverableFields.map((fieldItem, index) => {
                      const rowError = errors.deliverables?.[index]?.value;
                      const currentLength = (
                        watchedDeliverables[index]?.value ?? ""
                      ).trim().length;

                      return (
                        <li
                          key={fieldItem.id}
                          className="flex items-start gap-2.5"
                        >
                          <span
                            className="mt-2.5 flex size-5 shrink-0 items-center justify-center rounded-md bg-neutral-100 text-[0.6875rem] font-medium text-neutral-600 tabular-nums"
                            aria-hidden="true"
                          >
                            {index + 1}
                          </span>
                          <div className="min-w-0 flex-1 space-y-1">
                            <Label
                              htmlFor={`${baseId}-deliverable-${index}`}
                              className="sr-only"
                            >
                              Deliverable {index + 1}
                            </Label>
                            <Input
                              id={`${baseId}-deliverable-${index}`}
                              placeholder="e.g., Structural inspection and scope document"
                              maxLength={SERVICE_LIMITS.deliverableMax}
                              disabled={isLocked}
                              aria-invalid={Boolean(rowError)}
                              className="h-10 border-neutral-200 bg-white"
                              {...register(`deliverables.${index}.value`)}
                            />
                            <div className="flex items-center justify-between gap-2">
                              {rowError?.message ? (
                                <p role="alert" className="text-xs text-red-600">
                                  {rowError.message}
                                </p>
                              ) : (
                                <span />
                              )}
                              <CharacterCounter
                                current={currentLength}
                                max={SERVICE_LIMITS.deliverableMax}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => removeDeliverable(index)}
                            aria-label={`Remove deliverable ${index + 1}`}
                            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-transparent text-neutral-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:ring-2 focus-visible:ring-red-600/20 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* Secondary Column */}
          <div className="space-y-6 xl:col-span-4">
            {/* Visibility & Display Order */}
            <section
              aria-labelledby={`${baseId}-settings-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="border-b border-neutral-100 px-5 py-4 sm:px-6">
                <h2
                  id={`${baseId}-settings-heading`}
                  className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                >
                  Visibility &amp; ordering
                </h2>
              </header>

              <div className="space-y-5 p-5 sm:p-6">
                <div className="flex items-center justify-between gap-4 rounded-lg border border-neutral-200/80 bg-neutral-50/50 p-3.5">
                  <div className="space-y-0.5">
                    <Label
                      htmlFor={`${baseId}-active`}
                      className="text-sm font-medium text-neutral-950"
                    >
                      {isActiveValue ? "Active" : "Inactive"}
                    </Label>
                    <p className="text-xs leading-5 text-neutral-500">
                      {isActiveValue
                        ? "Visible on the public website."
                        : "Hidden from public listings."}
                    </p>
                  </div>
                  <Controller
                    control={control}
                    name="isActive"
                    render={({ field }) => (
                      <Switch
                        id={`${baseId}-active`}
                        checked={field.value}
                        disabled={isLocked}
                        onCheckedChange={(checked) => field.onChange(checked)}
                      />
                    )}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor={`${baseId}-sort-order`}>
                    Display order <span className="text-red-600">*</span>
                  </Label>
                  <Input
                    id={`${baseId}-sort-order`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={SERVICE_LIMITS.sortOrderMax}
                    step={1}
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.sortOrder)}
                    aria-describedby={`${baseId}-sort-order-help`}
                    className="h-10 border-neutral-200 bg-white tabular-nums"
                    {...register("sortOrder")}
                  />
                  <p
                    id={`${baseId}-sort-order-help`}
                    className="text-xs leading-5 text-neutral-500"
                  >
                    Lower numbers appear first (0–{SERVICE_LIMITS.sortOrderMax}
                    ).
                  </p>
                  {errors.sortOrder?.message ? (
                    <p role="alert" className="text-xs text-red-600">
                      {errors.sortOrder.message}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Image Preview & Alt Text (Uploads deferred to Phase 4) */}
            <section
              aria-labelledby={`${baseId}-media-heading`}
              className="rounded-xl border border-neutral-200/90 bg-white"
            >
              <header className="border-b border-neutral-100 px-5 py-4 sm:px-6">
                <h2
                  id={`${baseId}-media-heading`}
                  className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
                >
                  Service image
                </h2>
                <p className="mt-0.5 text-xs leading-5 text-neutral-500">
                  Preview only — image uploads arrive in Phase 4.
                </p>
              </header>

              <div className="space-y-5 p-5 sm:p-6">
                {isEdit && existingImageSrc ? (
                  <div className="space-y-2.5">
                    <div className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-neutral-200/80 bg-neutral-100">
                      {previewFailed ? (
                        <div className="flex flex-col items-center gap-1.5 text-neutral-400">
                          <ImageOff className="size-6" aria-hidden="true" />
                          <span className="text-xs">Preview unavailable</span>
                        </div>
                      ) : (
                        <Image
                          src={existingImageSrc}
                          alt={
                            altTextValue.trim() ||
                            initialService?.image.alt ||
                            "Service image preview"
                          }
                          fill
                          sizes="(min-width: 1280px) 360px, 100vw"
                          unoptimized={isExternalImageUrl(existingImageSrc)}
                          onError={() => setPreviewFailed(true)}
                          className={cn(
                            "object-cover",
                            isUsingFallbackPreview ? "opacity-75 grayscale-[20%]" : ""
                          )}
                        />
                      )}
                    </div>
                    <p className="text-xs leading-5 text-neutral-500">
                      {isUsingFallbackPreview
                        ? "Showing default fallback preview. No custom image metadata will be submitted."
                        : "Existing image metadata is preserved automatically when saving."}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-neutral-200 bg-neutral-50/60 px-4 py-10 text-center">
                    <div
                      className="mb-3 flex size-10 items-center justify-center rounded-lg border border-neutral-200/80 bg-white text-neutral-400"
                      aria-hidden="true"
                    >
                      <ImageIcon className="size-4" />
                    </div>
                    <p className="text-xs font-medium text-neutral-700">
                      Image uploads deferred to Phase 4
                    </p>
                    <p className="mt-1 max-w-[220px] text-[0.6875rem] leading-4 text-neutral-500">
                      You can set alternative text now. No fallback image URL
                      will be stored.
                    </p>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`${baseId}-alt-text`}>
                      Alternative text
                    </Label>
                    <CharacterCounter
                      current={altTextValue.trim().length}
                      max={SERVICE_LIMITS.altTextMax}
                    />
                  </div>
                  <Textarea
                    id={`${baseId}-alt-text`}
                    rows={2}
                    maxLength={SERVICE_LIMITS.altTextMax}
                    placeholder="Describe the service photograph for accessibility."
                    disabled={isLocked}
                    aria-invalid={Boolean(errors.altText)}
                    aria-describedby={
                      errors.altText ? `${baseId}-alt-text-error` : undefined
                    }
                    className="min-h-[76px] resize-y border-neutral-200 bg-white"
                    {...register("altText")}
                  />
                  {errors.altText?.message ? (
                    <p
                      id={`${baseId}-alt-text-error`}
                      role="alert"
                      className="text-xs text-red-600"
                    >
                      {errors.altText.message}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex flex-col-reverse gap-3 rounded-xl border border-neutral-200/90 bg-white px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-xs text-neutral-500">
            Fields marked with <span className="text-red-600">*</span> are
            required.
          </p>

          <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={isSubmitting}
              onClick={handleLeaveAttempt}
              className="h-10 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-800 hover:bg-neutral-50"
            >
              Cancel
            </Button>

            <Button
              type="submit"
              size="lg"
              disabled={isLocked}
              className="h-10 rounded-lg bg-neutral-950 px-5 text-sm font-medium text-white hover:bg-neutral-800 focus-visible:border-neutral-950 focus-visible:ring-3 focus-visible:ring-neutral-950/20 disabled:opacity-75"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{isEdit ? "Saving changes…" : "Creating…"}</span>
                </>
              ) : (
                <>
                  <Save className="size-4" aria-hidden="true" />
                  <span>{isEdit ? "Save Changes" : "Create Service"}</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </form>

      {/* Unsaved Changes Confirmation Dialog */}
      <Dialog.Root open={discardDialogOpen} onOpenChange={setDiscardDialogOpen}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-[2px] transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95">
            <Dialog.Title className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
              Discard unsaved changes?
            </Dialog.Title>
            <Dialog.Description className="mt-2 text-sm leading-6 text-neutral-600">
              You have unsaved edits on this service. Leaving now will discard
              your changes.
            </Dialog.Description>
            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Dialog.Close
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-9 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
                )}
              >
                Keep editing
              </Dialog.Close>
              <Button
                type="button"
                size="lg"
                onClick={handleConfirmDiscard}
                className="h-9 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700"
              >
                Discard changes
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
