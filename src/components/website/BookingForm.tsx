"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Mail,
  MapPin,
  Phone,
} from "lucide-react";
import { getDataAdapterMode, submitBooking } from "./data/contentAdapter";
import type {
  BookingFormConfig,
  ServiceCategory,
  SiteSettings,
} from "./types/cms";

interface BookingFormProps {
  config: BookingFormConfig;
  site: SiteSettings;
}

interface FormValues {
  fullName: string;
  mobileNumber: string;
  service: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const INITIAL_VALUES: FormValues = {
  fullName: "",
  mobileNumber: "",
  service: "",
};

/**
 * Validates Indian mobile numbers (10 digits starting with 6–9),
 * with optional +91 / 91 / 0 prefix and optional spaces or dashes.
 */
function isValidIndianMobile(raw: string): boolean {
  const cleaned = raw.trim().replace(/[\s\-()]/g, "");
  return /^(?:\+91|91|0)?[6-9]\d{9}$/.test(cleaned);
}

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};

  if (!values.fullName.trim()) {
    errors.fullName = "Please enter your full name.";
  }

  if (!values.mobileNumber.trim()) {
    errors.mobileNumber = "Please enter your mobile number.";
  } else if (!isValidIndianMobile(values.mobileNumber)) {
    errors.mobileNumber =
      "Please enter a valid 10-digit Indian mobile number (with or without +91).";
  }

  if (!values.service) {
    errors.service = "Please select a service.";
  }

  return errors;
}

export function BookingForm({ config, site }: BookingFormProps) {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<{
    referenceCode?: string;
    message: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isMockMode = getDataAdapterMode() === "mock";

  // Pre-select service safely from ?service=... query param
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const presetService = params.get("service");
    if (
      presetService &&
      config.serviceOptions.includes(presetService as ServiceCategory)
    ) {
      const id = window.requestAnimationFrame(() =>
        setValues((prev) => ({ ...prev, service: presetService })),
      );
      return () => window.cancelAnimationFrame(id);
    }
  }, [config.serviceOptions]);

  const handleChange = (field: keyof FormValues, value: string) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);

    const validationErrors = validate(values);
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstKey = Object.keys(validationErrors)[0];
      document.getElementById(`booking-${firstKey}`)?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await submitBooking({
        fullName: values.fullName.trim(),
        mobileNumber: values.mobileNumber.trim(),
        service: values.service as ServiceCategory,
      });

      if (response.status === "error") {
        setSubmitError(response.message);
      } else {
        setResult({
          referenceCode: response.referenceCode,
          message: config.successMessage,
        });
        setValues(INITIAL_VALUES);
        setErrors({});
      }
    } catch {
      setSubmitError("Could not process your request right now. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="kavis-grid-gap grid grid-cols-1 lg:grid-cols-12 lg:items-start">
      {/* Simplified 3-Field Booking Form Card */}
      <div className="kavis-card-radius border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-5 shadow-[0_1px_2px_rgba(32,35,33,0.04)] sm:p-8 lg:col-span-7 lg:p-9">
        {result ? (
          <div
            role="status"
            aria-live="polite"
            className="kavis-card-radius border border-[var(--kavis-status-success-border)] bg-[var(--kavis-status-success-bg)] p-6 sm:p-8"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-[var(--kavis-status-success)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="kavis-h3-card text-[var(--kavis-ink)]">
                  {config.successHeading}
                </h2>
                <p className="kavis-body mt-2 text-[var(--kavis-ink)]">
                  {result.message}
                </p>
                {result.referenceCode && (
                  <p className="mt-3 text-[0.8125rem] font-medium tracking-[0.06em] text-[var(--kavis-status-success)] uppercase">
                    Preview Reference: {result.referenceCode}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--kavis-status-success)] px-6 py-2.5 text-[0.875rem] font-medium text-[var(--kavis-status-success)] transition-colors hover:bg-[var(--kavis-status-success)] hover:text-[var(--kavis-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-status-success)]"
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate aria-busy={isSubmitting} className="space-y-5 sm:space-y-6">
            <div>
              <label
                htmlFor="booking-fullName"
                className="mb-1 block text-[0.875rem] font-medium text-[var(--kavis-ink)]"
              >
                Full Name <span className="text-[var(--kavis-status-error)]" aria-hidden="true">*</span>
              </label>
              <input
                id="booking-fullName"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                value={values.fullName}
                onChange={(e) => handleChange("fullName", e.target.value)}
                placeholder="Enter your full name"
                aria-invalid={Boolean(errors.fullName)}
                aria-describedby={errors.fullName ? "booking-fullName-err" : undefined}
                className="kavis-input min-h-[46px] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)]"
              />
              {errors.fullName && (
                <p id="booking-fullName-err" className="mt-1.5 text-[0.8125rem] font-medium text-[var(--kavis-status-error)]">
                  {errors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-mobileNumber"
                className="mb-1 block text-[0.875rem] font-medium text-[var(--kavis-ink)]"
              >
                Mobile Number <span className="text-[var(--kavis-status-error)]" aria-hidden="true">*</span>
              </label>
              <input
                id="booking-mobileNumber"
                name="mobileNumber"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                required
                value={values.mobileNumber}
                onChange={(e) => handleChange("mobileNumber", e.target.value)}
                placeholder="+91 98765 43210"
                aria-invalid={Boolean(errors.mobileNumber)}
                aria-describedby={
                  errors.mobileNumber ? "booking-mobileNumber-err" : undefined
                }
                className="kavis-input min-h-[46px] focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)]"
              />
              {errors.mobileNumber && (
                <p
                  id="booking-mobileNumber-err"
                  className="mt-1.5 text-[0.8125rem] font-medium text-[var(--kavis-status-error)]"
                >
                  {errors.mobileNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-service"
                className="mb-1 block text-[0.875rem] font-medium text-[var(--kavis-ink)]"
              >
                Select Service <span className="text-[var(--kavis-status-error)]" aria-hidden="true">*</span>
              </label>
              <div className="relative">
                <select
                  id="booking-service"
                  name="service"
                  required
                  value={values.service}
                  onChange={(e) => handleChange("service", e.target.value)}
                  aria-invalid={Boolean(errors.service)}
                  aria-describedby={errors.service ? "booking-service-err" : undefined}
                  className="kavis-input min-h-[46px] appearance-none bg-transparent pr-9 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)]"
                >
                  <option value="">Choose a service</option>
                  {config.serviceOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute top-1/2 right-1 h-4 w-4 -translate-y-1/2 text-[var(--kavis-ink-secondary)]"
                  aria-hidden="true"
                />
              </div>
              {errors.service && (
                <p id="booking-service-err" className="mt-1.5 text-[0.8125rem] font-medium text-[var(--kavis-status-error)]">
                  {errors.service}
                </p>
              )}
            </div>

            {submitError && (
              <div
                role="alert"
                className="kavis-card-radius flex items-start gap-2.5 border border-[var(--kavis-status-error)]/30 bg-[var(--kavis-status-error)]/8 px-4 py-3 text-[0.875rem] text-[var(--kavis-status-error)]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{submitError}</span>
              </div>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                aria-busy={isSubmitting}
                className="kavis-btn-text inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[var(--kavis-navy)] px-8 py-3 text-[var(--kavis-surface)] shadow-sm transition-colors hover:bg-[var(--kavis-navy-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] disabled:cursor-not-allowed disabled:opacity-65"
              >
                {isSubmitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{isSubmitting ? "Submitting…" : config.submitLabel}</span>
              </button>
              <p className="mt-3 text-center text-[0.75rem] text-[var(--kavis-ink-secondary)]">
                {config.privacyNote}
              </p>
            </div>

            {isMockMode && (
              <p className="border-t border-[var(--kavis-border)] pt-3 text-[0.75rem] text-[var(--kavis-ink-secondary)]">
                {config.mockModeNotice}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Direct Contact Details Panel */}
      <aside className="kavis-card-radius border border-[var(--kavis-border)] bg-[var(--kavis-bg)] p-5 shadow-[0_1px_2px_rgba(32,35,33,0.03)] sm:p-7 lg:col-span-5">
        <p className="kavis-eyebrow">Reach Us Directly</p>
        <h2 className="kavis-h3-card mt-2 text-[var(--kavis-ink)]">
          Contact Details
        </h2>
        <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)]">
          Prefer to speak directly with {site.brandName}? Call or visit our office in
          Chennai.
        </p>

        <ul className="mt-5 space-y-3 border-t border-[var(--kavis-border)] pt-5 text-[0.9375rem] text-[var(--kavis-ink)] sm:mt-6 sm:space-y-3.5">
          <li className="flex items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
              <MapPin
                className="h-4 w-4 text-[var(--kavis-navy)]"
                aria-hidden="true"
              />
            </span>
            <a
              href={site.addressMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 py-0.5 leading-[1.55] transition-colors hover:text-[var(--kavis-navy)] hover:underline"
            >
              {site.studioAddress}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
              <Phone
                className="h-4 w-4 text-[var(--kavis-navy)]"
                aria-hidden="true"
              />
            </span>
            <a
              href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
              className="inline-flex min-h-[44px] min-w-0 items-center font-medium transition-colors hover:text-[var(--kavis-navy)] hover:underline"
            >
              {site.contactPhone}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
              <Mail
                className="h-4 w-4 text-[var(--kavis-navy)]"
                aria-hidden="true"
              />
            </span>
            <a
              href={`mailto:${site.contactEmail}`}
              className="inline-flex min-h-[44px] min-w-0 items-center [overflow-wrap:anywhere] transition-colors hover:text-[var(--kavis-navy)] hover:underline"
            >
              {site.contactEmail}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
              <Clock
                className="h-4 w-4 text-[var(--kavis-navy)]"
                aria-hidden="true"
              />
            </span>
            <span className="min-w-0 py-1">{site.officeHours}</span>
          </li>
        </ul>
      </aside>
    </div>
  );
}
