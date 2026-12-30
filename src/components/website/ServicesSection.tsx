"use client";

import { useCallback, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import { useModalA11y } from "./useModalA11y";
import type { ServiceItem } from "./types/cms";

interface ServicesSectionProps {
  services: ServiceItem[];
  headingAs?: "h1" | "h2";
}

/**
 * Expandable 5-panel photographic Services gallery:
 * - Desktop (`lg+`): 5 horizontal full-bleed panels in a single row.
 *   First panel expanded by default; expands smoothly on hover or focus.
 * - Mobile/Tablet (`< lg`): vertically expandable stacked panels.
 * - Minimal rounded corners, subtle bottom gradient, small circular top-right
 *   arrow icon, zero large white buttons, full reduced-motion support.
 * - Clicking/tapping a collapsed panel expands it; clicking/tapping an
 *   expanded panel opens the existing accessible Service Details modal.
 */
export function ServicesSection({
  services,
  headingAs = "h2",
}: ServicesSectionProps) {
  const HeadingTag = headingAs;
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeService, setActiveService] = useState<ServiceItem | null>(null);
  const dialogTitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const safeActiveIndex =
    services.length > 0 ? Math.min(activeIndex, services.length - 1) : 0;

  const openService = (service: ServiceItem, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setActiveService(service);
  };

  const closeService = useCallback(() => {
    setActiveService(null);
  }, []);

  useModalA11y(
    Boolean(activeService),
    dialogRef,
    closeButtonRef,
    lastTriggerRef,
    closeService
  );

  const handlePanelClick = (
    service: ServiceItem,
    index: number,
    trigger: HTMLElement
  ) => {
    if (index === safeActiveIndex) {
      openService(service, trigger);
      return;
    }

    setActiveIndex(index);
  };

  return (
    <section
      id="services"
      aria-labelledby="services-heading"
      className="kavis-section bg-[var(--kavis-bg-muted)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <HeadingTag
            id="services-heading"
            className="kavis-h2-section text-[var(--kavis-ink)]"
          >
            Services
          </HeadingTag>
        </FadeIn>

        {services.length > 0 && (
          <FadeIn className="kavis-heading-gap">
            {/* Desktop: 5 expandable photographic panels in a single horizontal row */}
            <div
              role="group"
              aria-label="Services showcase"
              className="hidden h-[460px] flex-row gap-3 lg:flex xl:h-[520px]"
            >
              {services.map((service, index) => {
                const isExpanded = index === safeActiveIndex;
                const stepNumber = String(index + 1).padStart(2, "0");

                return (
                  <button
                    key={service.id}
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? `View details for ${service.title}`
                        : `Expand ${service.title}`
                    }
                    onMouseEnter={() => setActiveIndex(index)}
                    onFocus={() => setActiveIndex(index)}
                    onClick={(e) =>
                      handlePanelClick(service, index, e.currentTarget)
                    }
                    className={`group relative h-full min-w-0 cursor-pointer overflow-hidden rounded-xl bg-[var(--kavis-scrim)] text-left transition-[flex-grow] duration-500 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] motion-reduce:transition-none ${
                      isExpanded ? "flex-[3.4]" : "flex-[0.88]"
                    }`}
                  >
                    <Image
                      src={service.image.src}
                      alt={service.image.alt}
                      fill
                      unoptimized
                      priority={index === 0}
                      sizes={
                        isExpanded
                          ? "(max-width: 1280px) 52vw, 620px"
                          : "(max-width: 1280px) 18vw, 220px"
                      }
                      className={`object-cover transition-transform duration-700 ease-out motion-reduce:transform-none motion-reduce:transition-none ${
                        isExpanded
                          ? "scale-[1.02]"
                          : "scale-100 group-hover:scale-[1.04]"
                      }`}
                    />

                    {/* Subtle bottom gradient overlay for crisp contrast */}
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 transition-opacity duration-500 motion-reduce:transition-none ${
                        isExpanded
                          ? "bg-gradient-to-t from-black/82 via-black/32 to-black/10"
                          : "bg-gradient-to-t from-black/78 via-black/30 to-black/15"
                      }`}
                    />

                    {/* Top-right circular arrow indicator */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-300 motion-reduce:transition-none ${
                        isExpanded
                          ? "border-white bg-white text-[var(--kavis-ink)]"
                          : "border-white/35 bg-black/25 text-white backdrop-blur-sm group-hover:border-white/70 group-hover:bg-black/40"
                      }`}
                    >
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                    </span>

                    {/* Collapsed vertical title label */}
                    <span
                      aria-hidden={isExpanded}
                      className={`pointer-events-none absolute bottom-6 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap font-serif text-[0.9375rem] font-medium tracking-[0.02em] text-white/95 transition-opacity duration-200 [writing-mode:vertical-rl] rotate-180 motion-reduce:transition-none ${
                        isExpanded ? "opacity-0" : "opacity-100"
                      }`}
                    >
                      {service.title}
                    </span>

                    {/* Expanded content overlay */}
                    <div
                      aria-hidden={!isExpanded}
                      className={`absolute inset-x-0 bottom-0 z-10 p-6 transition-all duration-300 xl:p-7 motion-reduce:transition-none ${
                        isExpanded
                          ? "translate-y-0 opacity-100 delay-150"
                          : "pointer-events-none translate-y-3 opacity-0"
                      }`}
                    >
                      <span className="block font-sans text-[0.6875rem] font-semibold tracking-[0.14em] text-[var(--kavis-gold)] tabular-nums">
                        {stepNumber}
                      </span>
                      <h3 className="kavis-font-serif mt-1.5 text-[1.5rem] leading-[1.2] font-medium text-white xl:text-[1.75rem]">
                        {service.title}
                      </h3>
                      <p className="mt-2 line-clamp-2 max-w-md font-sans text-[0.875rem] leading-[1.55] text-white/85">
                        {service.shortDescription}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Mobile & Tablet: vertically expandable stacked panels */}
            <div
              role="group"
              aria-label="Services showcase"
              className="flex flex-col gap-3 lg:hidden"
            >
              {services.map((service, index) => {
                const isExpanded = index === safeActiveIndex;
                const stepNumber = String(index + 1).padStart(2, "0");

                return (
                  <button
                    key={service.id}
                    type="button"
                    aria-expanded={isExpanded}
                    aria-label={
                      isExpanded
                        ? `View details for ${service.title}`
                        : `Expand ${service.title}`
                    }
                    onClick={(e) =>
                      handlePanelClick(service, index, e.currentTarget)
                    }
                    className={`group relative w-full cursor-pointer overflow-hidden rounded-xl bg-[var(--kavis-scrim)] text-left transition-[height] duration-400 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] motion-reduce:transition-none ${
                      isExpanded ? "h-[280px] sm:h-[320px]" : "h-[84px] sm:h-[92px]"
                    }`}
                  >
                    <Image
                      src={service.image.src}
                      alt={service.image.alt}
                      fill
                      unoptimized
                      priority={index === 0}
                      sizes="100vw"
                      className={`object-cover transition-transform duration-500 ease-out motion-reduce:transform-none motion-reduce:transition-none ${
                        isExpanded ? "scale-[1.02]" : "scale-100"
                      }`}
                    />

                    {/* Subtle gradient overlay */}
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 ${
                        isExpanded
                          ? "bg-gradient-to-t from-black/82 via-black/35 to-black/15"
                          : "bg-gradient-to-r from-black/75 via-black/48 to-black/30"
                      }`}
                    />

                    {/* Top-right circular arrow */}
                    <span
                      aria-hidden="true"
                      className={`absolute top-3.5 right-3.5 z-10 flex h-8 w-8 items-center justify-center rounded-full border transition-colors duration-200 sm:top-4 sm:right-4 sm:h-9 sm:w-9 ${
                        isExpanded
                          ? "border-white bg-white text-[var(--kavis-ink)]"
                          : "border-white/35 bg-black/25 text-white backdrop-blur-sm"
                      }`}
                    >
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} />
                    </span>

                    {/* Title & description */}
                    <div
                      className={`absolute z-10 pr-14 ${
                        isExpanded
                          ? "inset-x-0 bottom-0 p-5"
                          : "inset-y-0 left-0 flex items-center px-5"
                      }`}
                    >
                      <div className="min-w-0">
                        {isExpanded && (
                          <span className="mb-1 block font-sans text-[0.6875rem] font-semibold tracking-[0.14em] text-[var(--kavis-gold)] tabular-nums">
                            {stepNumber}
                          </span>
                        )}
                        <h3
                          className={`kavis-font-serif font-medium text-white ${
                            isExpanded
                              ? "text-[1.375rem] leading-[1.2] sm:text-[1.5rem]"
                              : "truncate text-[1.0625rem] leading-tight sm:text-[1.1875rem]"
                          }`}
                        >
                          {service.title}
                        </h3>
                        {isExpanded && (
                          <p className="mt-1.5 line-clamp-2 font-sans text-[0.875rem] leading-[1.5] text-white/85">
                            {service.shortDescription}
                          </p>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </FadeIn>
        )}
      </div>

      {/* Preserved Accessible Service Details Modal */}
      {activeService && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogTitleId}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kavis-scrim)]/65 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeService();
          }}
        >
          <div
            ref={dialogRef}
            className="kavis-card-radius max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[var(--kavis-border)] bg-[var(--kavis-bg)] shadow-lg"
          >
            <div className="relative aspect-[16/9] w-full bg-[var(--kavis-bg-muted)]">
              <Image
                src={activeService.image.src}
                alt={activeService.image.alt}
                fill
                unoptimized
                sizes="(max-width: 768px) 100vw, 672px"
                className="object-cover"
              />
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeService}
                aria-label="Close service details"
                className="absolute top-4 right-4 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--kavis-bg)]/95 text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <h3
                id={dialogTitleId}
                className="kavis-h2-section text-[var(--kavis-ink)]"
              >
                {activeService.title}
              </h3>

              <p className="kavis-body mt-4 text-[var(--kavis-ink-secondary)]">
                {activeService.fullDescription}
              </p>

              <div className="kavis-card-radius mt-6 bg-[var(--kavis-bg-muted)] p-4 sm:p-5">
                <h4 className="kavis-eyebrow">What Is Included</h4>
                <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {activeService.deliverables.map((item) => (
                    <li
                      key={item}
                      className="kavis-body flex items-start gap-2 text-[var(--kavis-ink-secondary)]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--kavis-navy)]"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7 flex flex-col gap-3 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={closeService}
                  className="kavis-btn-text inline-flex min-h-[44px] items-center justify-center rounded-full border border-[var(--kavis-border-strong)] px-6 py-2.5 text-[var(--kavis-ink)] transition-colors hover:border-[var(--kavis-ink)]"
                >
                  Close
                </button>
                <Link
                  href={`/booking?service=${encodeURIComponent(activeService.category)}`}
                  onClick={() => setActiveService(null)}
                  className="kavis-btn-text inline-flex min-h-[44px] items-center justify-center rounded-full bg-[var(--kavis-navy)] px-6 py-2.5 text-[var(--kavis-surface)] transition-colors hover:bg-[var(--kavis-navy-hover)]"
                >
                  Book Consultation
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
