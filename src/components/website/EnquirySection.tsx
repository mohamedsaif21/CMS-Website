"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import { CheckCircle2, Clock, Mail, MapPin, Phone } from "lucide-react";
import { FadeIn } from "./FadeIn";
import { getDataAdapterMode, submitEnquiry } from "./data/contentAdapter";
import type { EnquiryFormConfig, SiteSettings } from "./types/cms";

interface EnquirySectionProps {
  config: EnquiryFormConfig;
  site: SiteSettings;
}

interface FormValues {
  fullName: string;
  email: string;
  phone: string;
  projectType: string;
  timeline: string;
  message: string;
}

type FormErrors = Partial<Record<keyof FormValues, string>>;

const INITIAL_VALUES: FormValues = {
  fullName: "",
  email: "",
  phone: "",
  projectType: "",
  timeline: "",
  message: "",
};

function validate(values: FormValues): FormErrors {
  const errors: FormErrors = {};
  if (!values.fullName.trim()) {
    errors.fullName = "Please enter your full name.";
  }
  const emailTrimmed = values.email.trim();
  if (!emailTrimmed) {
    errors.email = "Please enter your email address.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
    errors.email = "Please enter a valid email address.";
  }
  if (
    values.phone.trim() &&
    !/^[+\d\s()\-]{7,20}$/.test(values.phone.trim())
  ) {
    errors.phone = "Please enter a valid phone number or leave it blank.";
  }
  if (!values.projectType) {
    errors.projectType = "Please choose the type of project.";
  }
  if (values.message.trim().length < 10) {
    errors.message = "Please add a short note about your project.";
  }
  return errors;
}

export function EnquirySection({ config, site }: EnquirySectionProps) {
  const [values, setValues] = useState<FormValues>(INITIAL_VALUES);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<{
    referenceCode?: string;
    message: string;
  } | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const isMockMode = getDataAdapterMode() === "mock";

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
      const firstInvalidField = Object.keys(validationErrors)[0];
      const fieldEl = document.getElementById(`enquiry-${firstInvalidField}`);
      fieldEl?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await submitEnquiry({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        phone: values.phone.trim(),
        projectType: values.projectType,
        timeline: values.timeline,
        message: values.message.trim(),
      });

      if (result.status === "error") {
        setSubmitError(result.message);
      } else {
        setSubmitResult({
          referenceCode: result.referenceCode,
          message: result.message,
        });
        setValues(INITIAL_VALUES);
        setErrors({});
      }
    } catch {
      setSubmitError(
        "Unable to process your enquiry right now. Please try again or reach out by email.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="contact"
      aria-labelledby="contact-heading"
      className="border-t border-[#e3dcd0] bg-[#f7f4ee] px-5 py-16 sm:px-8 sm:py-20 lg:px-10 lg:py-28"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <p className="kavis-eyebrow mb-4">{config.eyebrow}</p>

          {/* Ref 2 floating white enquiry card layered cleanly over serene interior photography */}
          <div className="relative overflow-hidden rounded-3xl border border-[#e3dcd0] bg-[#e9e2d6]">
            <Image
              src={config.backgroundImage.src}
              alt={config.backgroundImage.alt}
              fill
              sizes="(max-width: 1280px) 100vw, 1280px"
              className="object-cover object-center"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[#1f1e1b]/20 lg:bg-[#1f1e1b]/12"
            />

            <div className="relative z-10 grid grid-cols-1 gap-6 p-4 sm:p-8 lg:grid-cols-12 lg:items-end lg:gap-8 lg:p-12">
              {/* Enquiry Form Card */}
              <div className="rounded-2xl border border-[#e3dcd0] bg-[#ffffff] p-6 shadow-sm sm:p-9 lg:col-span-7">
                <h2
                  id="contact-heading"
                  className="kavis-font-serif text-[clamp(1.875rem,2.7vw,2.25rem)] font-medium leading-[1.2] text-[#1e1d1a]"
                >
                  {config.heading}
                </h2>
                <p className="mt-2.5 max-w-lg text-[0.9375rem] leading-[1.66] text-[#585249]">
                  {config.description}
                </p>

                {submitResult ? (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mt-8 rounded-2xl border border-[#d6decb] bg-[#f4f6f0] p-6"
                  >
                    <div className="flex items-start gap-3">
                      <CheckCircle2
                        className="mt-0.5 h-5 w-5 shrink-0 text-[#4f5440]"
                        aria-hidden="true"
                      />
                      <div>
                        <h3 className="kavis-font-serif text-xl font-medium text-[#1f1e1b]">
                          {config.successHeading}
                        </h3>
                        <p className="mt-2 text-sm leading-[1.68] text-[#45423b]">
                          {submitResult.message}
                        </p>
                        {submitResult.referenceCode && (
                          <p className="mt-3 text-xs font-medium tracking-[0.06em] text-[#4f5440] uppercase">
                            Preview Reference: {submitResult.referenceCode}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => setSubmitResult(null)}
                          className="mt-5 inline-flex items-center rounded-full border border-[#4f5440] px-5 py-2 text-xs font-medium text-[#4f5440] transition-colors hover:bg-[#4f5440] hover:text-[#f7f4ee]"
                        >
                          Send Another Enquiry
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={handleSubmit}
                    noValidate
                    className="mt-7 space-y-5"
                  >
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="enquiry-fullName"
                          className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                        >
                          Full Name <span aria-hidden="true">*</span>
                        </label>
                        <input
                          id="enquiry-fullName"
                          name="fullName"
                          type="text"
                          autoComplete="name"
                          required
                          value={values.fullName}
                          onChange={(e) => handleChange("fullName", e.target.value)}
                          placeholder="Your name"
                          aria-invalid={Boolean(errors.fullName)}
                          aria-describedby={
                            errors.fullName ? "enquiry-fullName-error" : undefined
                          }
                          className="kavis-input"
                        />
                        {errors.fullName && (
                          <p
                            id="enquiry-fullName-error"
                            className="mt-1.5 text-xs text-[#9e3b2e]"
                          >
                            {errors.fullName}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="enquiry-email"
                          className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                        >
                          Email <span aria-hidden="true">*</span>
                        </label>
                        <input
                          id="enquiry-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          required
                          value={values.email}
                          onChange={(e) => handleChange("email", e.target.value)}
                          placeholder="you@example.com"
                          aria-invalid={Boolean(errors.email)}
                          aria-describedby={
                            errors.email ? "enquiry-email-error" : undefined
                          }
                          className="kavis-input"
                        />
                        {errors.email && (
                          <p
                            id="enquiry-email-error"
                            className="mt-1.5 text-xs text-[#9e3b2e]"
                          >
                            {errors.email}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="enquiry-phone"
                          className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                        >
                          Phone (Optional)
                        </label>
                        <input
                          id="enquiry-phone"
                          name="phone"
                          type="tel"
                          autoComplete="tel"
                          value={values.phone}
                          onChange={(e) => handleChange("phone", e.target.value)}
                          placeholder="+1 (555) 234-5678"
                          aria-invalid={Boolean(errors.phone)}
                          aria-describedby={
                            errors.phone ? "enquiry-phone-error" : undefined
                          }
                          className="kavis-input"
                        />
                        {errors.phone && (
                          <p
                            id="enquiry-phone-error"
                            className="mt-1.5 text-xs text-[#9e3b2e]"
                          >
                            {errors.phone}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="enquiry-projectType"
                          className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                        >
                          Project Type <span aria-hidden="true">*</span>
                        </label>
                        <select
                          id="enquiry-projectType"
                          name="projectType"
                          required
                          value={values.projectType}
                          onChange={(e) => handleChange("projectType", e.target.value)}
                          aria-invalid={Boolean(errors.projectType)}
                          aria-describedby={
                            errors.projectType ? "enquiry-projectType-error" : undefined
                          }
                          className="kavis-input bg-transparent"
                        >
                          <option value="">Select a service</option>
                          {config.projectTypeOptions.map((option) => (
                            <option key={option} value={option}>
                              {option}
                            </option>
                          ))}
                        </select>
                        {errors.projectType && (
                          <p
                            id="enquiry-projectType-error"
                            className="mt-1.5 text-xs text-[#9e3b2e]"
                          >
                            {errors.projectType}
                          </p>
                        )}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="enquiry-timeline"
                        className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                      >
                        Preferred Timeline
                      </label>
                      <select
                        id="enquiry-timeline"
                        name="timeline"
                        value={values.timeline}
                        onChange={(e) => handleChange("timeline", e.target.value)}
                        className="kavis-input bg-transparent"
                      >
                        <option value="">Flexible / Exploring ideas</option>
                        {config.timelineOptions.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="enquiry-message"
                        className="block text-xs font-medium tracking-[0.06em] text-[#5a554c] uppercase"
                      >
                        Project Details <span aria-hidden="true">*</span>
                      </label>
                      <textarea
                        id="enquiry-message"
                        name="message"
                        rows={3}
                        required
                        value={values.message}
                        onChange={(e) => handleChange("message", e.target.value)}
                        placeholder="Tell us about your property, rooms involved, and what you would love to achieve."
                        aria-invalid={Boolean(errors.message)}
                        aria-describedby={
                          errors.message ? "enquiry-message-error" : undefined
                        }
                        className="kavis-input resize-y"
                      />
                      {errors.message && (
                        <p
                          id="enquiry-message-error"
                          className="mt-1.5 text-xs text-[#9e3b2e]"
                        >
                          {errors.message}
                        </p>
                      )}
                    </div>

                    {submitError && (
                      <p role="alert" className="text-sm text-[#9e3b2e]">
                        {submitError}
                      </p>
                    )}

                    <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="inline-flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#1e1d1a] px-7 py-3 text-[0.8125rem] font-medium text-[#fbfaf6] transition-colors duration-200 hover:bg-[#8e6d51] disabled:opacity-60 sm:w-auto"
                      >
                        {isSubmitting ? "Sending…" : config.submitLabel}
                      </button>
                      <p className="text-[0.75rem] leading-relaxed text-[#686157] sm:max-w-xs sm:text-right">
                        {config.privacyNote}
                      </p>
                    </div>

                    {isMockMode && (
                      <p className="border-t border-[#efeae1] pt-3 text-[0.75rem] leading-relaxed text-[#686157]">
                        {config.mockModeNotice}
                      </p>
                    )}
                  </form>
                )}
              </div>

              {/* Quiet Contact Information Card */}
              <aside className="rounded-2xl border border-[#e3dcd0]/90 bg-[#fbf9f5]/95 p-6 backdrop-blur-sm sm:p-7 lg:col-span-5">
                <p className="kavis-eyebrow">Contact Details</p>
                <h3 className="kavis-font-serif mt-2 text-[1.375rem] font-medium leading-[1.28] text-[#1e1d1a]">
                  Talk with our team
                </h3>
                <p className="mt-2 text-[0.9375rem] leading-[1.65] text-[#585249]">
                  Share your goals and we will arrange a site visit to discuss scope,
                  materials, and next steps.
                </p>

                <ul className="mt-6 space-y-4 border-t border-[#e3dcd0] pt-5 text-sm text-[#3a3630]">
                  <li className="flex items-start gap-3">
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#8e6d51]"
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
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
