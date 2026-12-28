"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { ServiceItem } from "./types/cms";

interface ServicesSectionProps {
  services: ServiceItem[];
  headingAs?: "h1" | "h2";
}

/**
 * Minimal Services section:
 * Heading ONLY: "Services"
 * Exactly 5 borderless rounded image cards containing ONLY:
 * Renovation image, Service title, one short description, and View Service button.
 * Zero category badges and zero extra feature labels.
 */
export function ServicesSection({ services, headingAs = "h2" }: ServicesSectionProps) {
  const HeadingTag = headingAs;
  const [activeService, setActiveService] = useState<ServiceItem | null>(null);
  const dialogTitleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const openService = (service: ServiceItem, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setActiveService(service);
  };

  const closeService = () => {
    setActiveService(null);
    window.requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!activeService) return;

    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActiveService(null);
        window.requestAnimationFrame(() => {
          lastTriggerRef.current?.focus();
        });
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activeService]);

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

        {/* Dynamic responsive layout: 1-col mobile, 2-col tablet, 3-col desktop, centered incomplete final row */}
        <div className="kavis-heading-gap kavis-grid-gap flex flex-wrap justify-center">
          {services.map((service, index) => (
            <FadeIn
              key={service.id}
              delayMs={(index % 3) * 55}
              className="w-full sm:w-[calc((100%-var(--kavis-grid-gap))/2)] lg:w-[calc((100%-2*var(--kavis-grid-gap))/3)]"
            >
              <article className="kavis-card-radius group relative flex h-full w-full aspect-[4/3.5] min-h-[260px] flex-col justify-end overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-scrim)] transition-colors duration-200 hover:border-[var(--kavis-border-strong)] sm:aspect-[4/4.5] sm:min-h-[380px]">
                <Image
                  src={service.image.src}
                  alt={service.image.alt}
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />

                {/* Bottom scrim for crisp white text contrast */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-[var(--kavis-scrim)]/92 via-[var(--kavis-scrim)]/68 to-transparent"
                />

                <div className="relative z-10 p-5 sm:p-6">
                  <h3 className="kavis-h3-card text-[var(--kavis-surface)]">
                    {service.title}
                  </h3>

                  <p className="kavis-desc mt-1.5 line-clamp-2 text-[var(--kavis-ink-on-dark-muted)] sm:mt-2">
                    {service.shortDescription}
                  </p>

                  <div className="mt-4">
                    <button
                      type="button"
                      onClick={(e) => openService(service, e.currentTarget)}
                      className="kavis-btn kavis-btn-text inline-flex w-full items-center justify-center rounded-full bg-[var(--kavis-surface)] px-5 py-2.5 text-[var(--kavis-ink)] transition-colors duration-200 hover:bg-[var(--kavis-surface-hover)]"
                    >
                      View Service
                    </button>
                  </div>
                </div>
              </article>
            </FadeIn>
          ))}
        </div>
      </div>

      {/* Service Details Modal */}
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
          <div className="kavis-card-radius max-h-[90vh] w-full max-w-2xl overflow-y-auto border border-[var(--kavis-border)] bg-[var(--kavis-bg)] shadow-lg">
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
                <h4 className="kavis-eyebrow">
                  What Is Included
                </h4>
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
