"use client";

import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Clock, Mail, MapPin, Phone } from "lucide-react";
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
    <div className="grid grid-cols-1 gap-5 sm:gap-8 lg:grid-cols-12 lg:items-start">
      {/* Simplified 3-Field Booking Form Card */}
      <div className="rounded-[20px] border border-[#e3dcd0] bg-[#ffffff] p-5 shadow-sm sm:rounded-[24px] sm:p-9 lg:col-span-7">
        {result ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-[20px] border border-[#d6decb] bg-[#f4f6f0] p-6 sm:p-8"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-[#5c614c]"
                aria-hidden="true"
              />
              <div>
                <h2 className="kavis-font-serif text-[1.5rem] font-medium text-[#1e1d1a]">
                  {config.successHeading}
                </h2>
                <p className="mt-2 text-[0.9375rem] leading-[1.68] text-[#45423b]">
                  {result.message}
                </p>
                {result.referenceCode && (
                  <p className="mt-3 text-[0.8125rem] font-medium tracking-[0.06em] text-[#5c614c] uppercase">
                    Preview Reference: {result.referenceCode}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#5c614c] px-6 py-2.5 text-[0.875rem] font-medium text-[#5c614c] transition-colors hover:bg-[#5c614c] hover:text-[#ffffff]"
                >
                  Submit Another Request
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            <div>
              <label
                htmlFor="booking-fullName"
                className="block text-[0.875rem] font-medium text-[#38342d]"
              >
                Full Name <span aria-hidden="true">*</span>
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
                className="kavis-input"
              />
              {errors.fullName && (
                <p id="booking-fullName-err" className="mt-1.5 text-[0.8125rem] text-[#9e3b2e]">
                  {errors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-mobileNumber"
                className="block text-[0.875rem] font-medium text-[#38342d]"
              >
                Mobile Number <span aria-hidden="true">*</span>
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
                className="kavis-input"
              />
              {errors.mobileNumber && (
                <p
                  id="booking-mobileNumber-err"
                  className="mt-1.5 text-[0.8125rem] text-[#9e3b2e]"
                >
                  {errors.mobileNumber}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="booking-service"
                className="block text-[0.875rem] font-medium text-[#38342d]"
              >
                Select Service <span aria-hidden="true">*</span>
              </label>
              <select
                id="booking-service"
                name="service"
                required
                value={values.service}
                onChange={(e) => handleChange("service", e.target.value)}
                aria-invalid={Boolean(errors.service)}
                aria-describedby={errors.service ? "booking-service-err" : undefined}
                className="kavis-input bg-transparent"
              >
                <option value="">Choose a service</option>
                {config.serviceOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              {errors.service && (
                <p id="booking-service-err" className="mt-1.5 text-[0.8125rem] text-[#9e3b2e]">
                  {errors.service}
                </p>
              )}
            </div>

            {submitError && (
              <p role="alert" className="text-[0.875rem] text-[#9e3b2e]">
                {submitError}
              </p>
            )}

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex min-h-[48px] w-full items-center justify-center rounded-full bg-[#1e1d1a] px-8 py-3 text-[0.9375rem] font-medium text-[#fbfaf6] transition-colors hover:bg-[#5c614c] disabled:opacity-60"
              >
                {isSubmitting ? "Submitting…" : config.submitLabel}
              </button>
              <p className="mt-3 text-center text-[0.75rem] text-[#686157]">
                {config.privacyNote}
              </p>
            </div>

            {isMockMode && (
              <p className="border-t border-[#efeae1] pt-3 text-[0.75rem] text-[#686157]">
                {config.mockModeNotice}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Direct Contact Details Panel */}
      <aside className="rounded-[20px] border border-[#e3dcd0] bg-[#fbfaf6] p-5 sm:rounded-[24px] sm:p-7 lg:col-span-5">
        <p className="kavis-eyebrow">Reach Us Directly</p>
        <h2 className="kavis-font-serif mt-2 text-[1.5rem] font-medium text-[#1e1d1a]">
          Contact Details
        </h2>
        <p className="mt-2 text-[0.9375rem] leading-[1.65] text-[#585249]">
          Prefer to speak directly with {site.brandName}? Call or visit our office in
          Chennai.
        </p>

        <ul className="mt-6 space-y-4 border-t border-[#e5dfd4] pt-5 text-[0.9375rem] text-[#38342d]">
          <li className="flex items-start gap-3">
            <MapPin
              className="mt-1 h-4 w-4 shrink-0 text-[#8e6d51]"
              aria-hidden="true"
            />
            <a
              href={site.addressMapUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="leading-[1.6] transition-colors hover:text-[#1e1d1a] hover:underline"
            >
              {site.studioAddress}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <Phone
              className="h-4 w-4 shrink-0 text-[#8e6d51]"
              aria-hidden="true"
            />
            <a
              href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
              className="font-medium transition-colors hover:text-[#1e1d1a] hover:underline"
            >
              {site.contactPhone}
            </a>
          </li>
          <li className="flex items-center gap-3">
            <Mail
              className="h-4 w-4 shrink-0 text-[#8e6d51]"
              aria-hidden="true"
            />
            <a
              href={`mailto:${site.contactEmail}`}
              className="transition-colors hover:text-[#1e1d1a] hover:underline"
            >
              {site.contactEmail}
            </a>
          </li>
          <li className="flex items-start gap-3">
            <Clock
              className="mt-0.5 h-4 w-4 shrink-0 text-[#8e6d51]"
              aria-hidden="true"
            />
            <span>{site.officeHours}</span>
          </li>
        </ul>
      </aside>
    </div>
  );
}
