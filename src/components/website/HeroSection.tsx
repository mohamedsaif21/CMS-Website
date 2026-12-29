import type { CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import type { HeroContent } from "./types/cms";

interface HeroSectionProps {
  content: HeroContent;
}

/**
 * Architectural two-column hero:
 * Balanced 45:55 composition on desktop, single-column stack on mobile/tablet,
 * clear editorial typography hierarchy, navy primary and outlined secondary CTAs,
 * and clean framed photography using scoped design tokens.
 */
export function HeroSection({ content }: HeroSectionProps) {
  return (
    <section
      id="home"
      aria-labelledby="hero-heading"
      className="kavis-section bg-[var(--kavis-bg-muted)]"
    >
      <div className="kavis-container">
        <div className="kavis-grid-gap grid grid-cols-1 items-center lg:grid-cols-[45fr_55fr]">
          {/* Left Column (45% desktop): Editorial Copy & CTAs */}
          <div className="max-w-xl">
            <p className="kavis-eyebrow">{content.categoryLabel}</p>

            <h1
              id="hero-heading"
              className="kavis-h1-hero mt-3 text-[var(--kavis-ink)]"
            >
              {content.headline}
            </h1>

            <p className="kavis-body mt-4 text-[var(--kavis-ink-secondary)] sm:mt-5">
              {content.subheadline}
            </p>

            <div className="mt-[var(--kavis-heading-gap)] flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href={content.primaryCta.href}
                className="kavis-btn kavis-btn-text inline-flex items-center justify-center rounded-full bg-[var(--kavis-navy)] px-7 py-3 text-[var(--kavis-surface)] transition-colors duration-200 hover:bg-[var(--kavis-navy-hover)]"
              >
                {content.primaryCta.label}
              </Link>

              <Link
                href="/booking"
                className="kavis-btn kavis-btn-text inline-flex items-center justify-center rounded-full border border-[var(--kavis-navy)] bg-transparent px-7 py-3 text-[var(--kavis-navy)] transition-colors duration-200 hover:bg-[var(--kavis-navy)] hover:text-[var(--kavis-surface)]"
              >
                Book Consultation
              </Link>
            </div>
          </div>

          {/* Right Column (55% desktop): Clean Framed Architectural Imagery */}
          <div className="kavis-card-radius relative aspect-[16/10] w-full overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
            <Image
              src={content.backgroundImage.src}
              alt={content.backgroundImage.alt}
              fill
              unoptimized
              priority
              sizes="(max-width: 1024px) 100vw, 55vw"
              className="kavis-img-focal object-cover"
              style={
                {
                  objectFit: content.backgroundImage.objectFit ?? "cover",
                  "--img-pos-desktop":
                    content.backgroundImage.objectPosition ?? "50% 50%",
                  "--img-pos-mobile":
                    content.backgroundImage.mobileObjectPosition ??
                    content.backgroundImage.objectPosition ??
                    "50% 50%",
                } as CSSProperties
              }
            />
          </div>
        </div>
      </div>
    </section>
  );
}
