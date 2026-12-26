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
      className="bg-[#f4f0e8] px-4 pt-4 pb-12 sm:px-6 sm:pt-6 sm:pb-14 lg:px-8 lg:pt-6 lg:pb-16"
    >
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[24px] border border-[#ddd5c7] bg-[#22201c] sm:rounded-[32px]">
        {/* Full-cover architectural photography */}
        <Image
          src={content.backgroundImage.src}
          alt={content.backgroundImage.alt}
          fill
          priority
          sizes="(max-width: 1280px) 100vw, 1280px"
          className="object-cover object-center"
        />

        {/* Subtle dark gradient overlay for crisp left-side text readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#141310]/85 via-[#141310]/55 to-[#141310]/15 sm:from-[#141310]/80 sm:via-[#141310]/45 sm:to-transparent"
        />

        {/* Vertically centered left-aligned hero content */}
        <div className="relative z-10 flex min-h-[420px] items-center px-6 py-16 sm:min-h-[480px] sm:px-12 sm:py-20 lg:min-h-[540px] lg:px-16">
          <div className="max-w-xl">
            <p className="text-[0.8125rem] font-medium tracking-[0.04em] text-[#ece7de] sm:text-[0.875rem]">
              {content.categoryLabel}
            </p>

            <h1
              id="hero-heading"
              className="kavis-font-serif mt-3 text-[clamp(2.25rem,4.6vw,3.75rem)] font-semibold leading-[1.08] tracking-[-0.015em] text-[#ffffff] text-balance"
            >
              {content.headline}
            </h1>

            <p className="mt-5 max-w-lg text-[0.9375rem] leading-[1.68] text-[#efeae1] sm:text-[1.0625rem]">
              {content.subheadline}
            </p>

            <div className="mt-8">
              <Link
                href={content.primaryCta.href}
                className="inline-flex min-h-[48px] items-center justify-center rounded-full bg-[#5c614c] px-8 py-3 text-[0.9375rem] font-medium text-[#f9f7f2] transition-colors duration-200 hover:bg-[#494e3c]"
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
