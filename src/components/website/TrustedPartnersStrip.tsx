import Image from "next/image";
import {
  ClipboardCheck,
  FileText,
  Hammer,
  KeyRound,
  type LucideIcon,
} from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { ClientItem } from "./types/cms";

interface TrustedPartnersStripProps {
  heading: string;
  description: string;
  clients: ClientItem[];
}

interface TrustPillar {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
}

/**
 * Verified business trust pillars grounded exclusively in existing approved
 * KAVI'S Construction and Renovation copy (no invented warranties or metrics).
 */
const TRUST_PILLARS: ReadonlyArray<TrustPillar> = [
  {
    id: "on-site-inspection",
    icon: ClipboardCheck,
    title: "On-Site Inspection",
    description:
      "Room assessment and early moisture checks to help prevent future leaks.",
  },
  {
    id: "transparent-estimates",
    icon: FileText,
    title: "Transparent Estimates",
    description:
      "Written scope and clear cost estimate shared before site work begins.",
  },
  {
    id: "quality-workmanship",
    icon: Hammer,
    title: "Quality Workmanship",
    description:
      "Proper surface prep, waterproofing, and durable everyday finishes.",
  },
  {
    id: "project-handover",
    icon: KeyRound,
    title: "Project Handover",
    description:
      "Tidy work areas and a careful room-by-room walkthrough at completion.",
  },
];

/**
 * Phase 6.2 — "Why Choose KAVI'S?" Business Trust Pillars.
 * Replaces placeholder text-only partner names from public rendering while
 * preserving the existing component signature and props for seamless CMS
 * compatibility. When real client logo assets (`client.logo`) are provided by
 * the CMS in the future, they render cleanly below the trust pillars.
 */
export function TrustedPartnersStrip({
  heading,
  description,
  clients,
}: TrustedPartnersStripProps) {
  // Never render placeholder text-only names publicly; show client strip only
  // once real logo assets are supplied by the CMS.
  const verifiedClientLogos = clients.filter((client) => Boolean(client.logo));

  return (
    <section
      aria-labelledby="why-choose-kavis-heading"
      className="kavis-section border-t border-[var(--kavis-border)] bg-[var(--kavis-surface)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="why-choose-kavis-heading"
              className="kavis-h2-section text-[var(--kavis-ink)]"
            >
              Why Choose KAVI&apos;S?
            </h2>
            <p className="kavis-body mt-2.5 text-[var(--kavis-ink-secondary)]">
              Clear planning, careful work, and a smooth handover.
            </p>
          </div>
        </FadeIn>

        {/* Four horizontal pillars on desktop, 2x2 on mobile/tablet, 1-col on narrow screens */}
        <ul className="kavis-heading-gap grid grid-cols-1 gap-y-0 min-[400px]:grid-cols-2 min-[400px]:gap-x-6 min-[400px]:gap-y-2 lg:grid-cols-4 lg:gap-0 lg:divide-x lg:divide-[var(--kavis-border)]">
          {TRUST_PILLARS.map((pillar, index) => {
            const Icon = pillar.icon;

            return (
              <li
                key={pillar.id}
                className="border-t border-[var(--kavis-border)] py-5 first:border-t-0 first:pt-1 min-[400px]:[&:nth-child(2)]:border-t-0 min-[400px]:[&:nth-child(2)]:pt-1 lg:border-t-0 lg:px-6 lg:py-1 lg:first:pl-0 lg:last:pr-0"
              >
                <FadeIn delayMs={index * 60} className="h-full">
                  <div className="flex h-full flex-col items-start">
                    <span
                      aria-hidden="true"
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--kavis-gold-border)] bg-[var(--kavis-gold-tint)] text-[var(--kavis-gold)]"
                    >
                      <Icon className="h-5 w-5" strokeWidth={1.6} />
                    </span>

                    <div
                      aria-hidden="true"
                      className="mt-4 h-[2px] w-7 bg-[var(--kavis-gold)]"
                    />

                    <h3 className="kavis-h3-card mt-3 text-[1.125rem] leading-[1.3] text-[var(--kavis-ink)] sm:text-[1.25rem]">
                      {pillar.title}
                    </h3>

                    <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)]">
                      {pillar.description}
                    </p>
                  </div>
                </FadeIn>
              </li>
            );
          })}
        </ul>

        {/* Preserved future CMS slot: renders only when real logo assets exist */}
        {verifiedClientLogos.length > 0 && (
          <FadeIn className="mt-12 border-t border-[var(--kavis-border)] pt-10">
            <div className="mx-auto max-w-xl text-center">
              <p className="kavis-eyebrow">{heading}</p>
              <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)]">
                {description}
              </p>
            </div>

            <ul
              aria-label="Client companies"
              className="mt-6 flex flex-wrap items-center justify-center gap-x-10 gap-y-4"
            >
              {verifiedClientLogos.map((client) => (
                <li
                  key={client.id}
                  className="flex min-h-[44px] shrink-0 items-center justify-center"
                >
                  <Image
                    src={client.logo!.src}
                    alt={client.logo!.alt}
                    width={client.logo!.width ?? 140}
                    height={client.logo!.height ?? 36}
                    unoptimized
                    className="h-8 w-auto max-w-[140px] object-contain opacity-80 grayscale transition-opacity duration-200 hover:opacity-100 sm:h-9"
                  />
                </li>
              ))}
            </ul>
          </FadeIn>
        )}
      </div>
    </section>
  );
}
