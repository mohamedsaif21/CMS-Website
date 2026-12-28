import Image from "next/image";
import Link from "next/link";
import type { HeroContent } from "./types/cms";

interface HeroSectionProps {
  content: HeroContent;
}

/**
 * Architectural rounded hero matching the attached reference:
 * Full-bleed background photograph inside a wide rounded container,
 * subtle dark gradient scrim on the left, vertically centered left-aligned copy,
 * category label, bold headline, supporting text, and olive pill CTA.
 */
export function HeroSection({ content }: HeroSectionProps) {
  return (
    <section
      id="home"
      aria-labelledby="hero-heading"
      className="bg-[var(--kavis-bg-muted)] px-3 pt-3 pb-8 sm:px-6 sm:pt-6 sm:pb-14 lg:px-8 lg:pt-6 lg:pb-16"
    >
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[20px] border border-[var(--kavis-border)] bg-[var(--kavis-scrim)] sm:rounded-[32px]">
        {/* Full-cover architectural photography */}
        <Image
          src={content.backgroundImage.src}
          alt={content.backgroundImage.alt}
          fill
          unoptimized
          priority
          sizes="(max-width: 1280px) 100vw, 1280px"
          className="object-cover object-center"
        />

        {/* Subtle dark gradient overlay for crisp left-side text readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--kavis-scrim)]/85 via-[var(--kavis-scrim)]/55 to-[var(--kavis-scrim)]/15 sm:from-[var(--kavis-scrim)]/80 sm:via-[var(--kavis-scrim)]/45 sm:to-transparent"
        />

        {/* Vertically centered left-aligned hero content */}
        <div className="relative z-10 flex min-h-[290px] items-center px-5 py-10 sm:min-h-[480px] sm:px-12 sm:py-20 lg:min-h-[540px] lg:px-16">
          <div className="max-w-xl">
            <p className="kavis-desc font-medium tracking-[0.04em] text-[var(--kavis-ink-on-dark-muted)]">
              {content.categoryLabel}
            </p>

            <h1
              id="hero-heading"
              className="kavis-h1-hero mt-2 text-[var(--kavis-surface)] sm:mt-3"
            >
              {content.headline}
            </h1>

            <p className="kavis-body mt-3 max-w-lg text-[var(--kavis-ink-on-dark-muted)] sm:mt-5">
              {content.subheadline}
            </p>

            <div className="mt-5 sm:mt-8">
              <Link
                href={content.primaryCta.href}
                className="kavis-btn-text inline-flex min-h-[42px] items-center justify-center rounded-full bg-[var(--kavis-gold)] px-6 py-2.5 text-[var(--kavis-navy)] transition-colors duration-200 hover:bg-[var(--kavis-gold-hover)] sm:min-h-[48px] sm:px-8 sm:py-3"
              >
                {content.primaryCta.label}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
