"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { ServiceItem } from "./types/cms";

interface ServicesSectionProps {
  services: ServiceItem[];
}

/**
 * Minimal Services section:
 * Heading ONLY: "Services"
 * Exactly 5 borderless rounded image cards containing ONLY:
 * Renovation image, Service title, one short description, and View Service button.
 * Zero category badges and zero extra feature labels.
 */
export function ServicesSection({ services }: ServicesSectionProps) {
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
      className="bg-[#f5f1ea] px-4 py-10 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <h2
            id="services-heading"
            className="kavis-font-serif text-[1.5rem] font-medium leading-[1.2] text-[#1e1d1a] sm:text-[clamp(1.875rem,2.7vw,2.25rem)]"
          >
            Services
          </h2>
        </FadeIn>

        {/* Exactly 5 borderless image cards — image, title, short description, View Service ONLY */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3 lg:gap-7">
          {services.map((service, index) => (
            <FadeIn key={service.id} delayMs={(index % 3) * 55} className="h-full">
              <article className="relative flex aspect-[4/3.5] min-h-[250px] w-full flex-col justify-end overflow-hidden rounded-[20px] bg-[#24221f] sm:aspect-[4/4.65] sm:min-h-[400px] sm:rounded-[24px]">
                <Image
                  src={service.image.src}
                  alt={service.image.alt}
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover"
                />

                {/* Soft bottom gradient for crisp white text contrast */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%] bg-gradient-to-t from-[#141311]/95 via-[#141311]/72 to-transparent sm:h-[62%]"
                />

                <div className="relative z-10 px-4 pt-8 pb-4 sm:px-6 sm:pt-10 sm:pb-6">
                  <h3 className="kavis-font-serif text-[1.15rem] font-medium leading-[1.24] text-[#ffffff] sm:text-[1.45rem]">
                    {service.title}
                  </h3>

                  <p className="mt-1.5 line-clamp-2 text-[0.8125rem] leading-[1.52] text-[#ece7dd] sm:mt-2 sm:text-[0.875rem] sm:leading-[1.58]">
                    {service.shortDescription}
                  </p>

                  <div className="mt-3 sm:mt-4">
                    <button
                      type="button"
                      onClick={(e) => openService(service, e.currentTarget)}
                      className="inline-flex min-h-[40px] w-full items-center justify-center rounded-full bg-[#ffffff] px-4 py-2 text-[0.8125rem] font-medium text-[#1e1d1a] transition-colors duration-200 hover:bg-[#efeae1] sm:min-h-[46px] sm:px-5 sm:py-2.5 sm:text-[0.875rem]"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1b19]/65 p-4 backdrop-blur-[2px] sm:p-6"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeService();
          }}
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[24px] bg-[#fbfaf6] shadow-xl">
            <div className="relative aspect-[16/9] w-full bg-[#eae3d7]">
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
                className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#fbfaf6]/95 text-[#1e1d1a] transition-colors hover:bg-[#ffffff]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-6 sm:p-8">
              <h3
                id={dialogTitleId}
                className="kavis-font-serif text-[1.75rem] font-medium leading-[1.2] text-[#1e1d1a]"
              >
                {activeService.title}
              </h3>

              <p className="mt-4 text-[0.9375rem] leading-[1.7] text-[#585249] sm:text-[1rem]">
                {activeService.fullDescription}
              </p>

              <div className="mt-6 rounded-[18px] bg-[#f5f1ea] p-4 sm:p-5">
                <h4 className="font-sans text-[0.75rem] font-medium tracking-[0.12em] text-[#1e1d1a] uppercase">
                  What Is Included
                </h4>
                <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {activeService.deliverables.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2 text-[0.9375rem] text-[#585249]"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#8e6d51]"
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
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#cfc7ba] px-6 py-2.5 text-[0.8125rem] font-medium text-[#1e1d1a] transition-colors hover:border-[#1e1d1a]"
                >
                  Close
                </button>
                <Link
                  href={`/booking?service=${encodeURIComponent(activeService.category)}`}
                  onClick={() => setActiveService(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1e1d1a] px-6 py-2.5 text-[0.8125rem] font-medium text-[#fbfaf6] transition-colors hover:bg-[#5c614c]"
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
