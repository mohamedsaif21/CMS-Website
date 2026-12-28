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
      className="bg-[#f4f0e8] px-3 pt-3 pb-8 sm:px-6 sm:pt-6 sm:pb-14 lg:px-8 lg:pt-6 lg:pb-16"
    >
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[20px] border border-[#ddd5c7] bg-[#22201c] sm:rounded-[32px]">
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
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#141310]/85 via-[#141310]/55 to-[#141310]/15 sm:from-[#141310]/80 sm:via-[#141310]/45 sm:to-transparent"
        />

        {/* Vertically centered left-aligned hero content */}
        <div className="relative z-10 flex min-h-[290px] items-center px-5 py-10 sm:min-h-[480px] sm:px-12 sm:py-20 lg:min-h-[540px] lg:px-16">
          <div className="max-w-xl">
            <p className="text-[0.75rem] font-medium tracking-[0.04em] text-[#ece7de] sm:text-[0.875rem]">
              {content.categoryLabel}
            </p>

            <h1
              id="hero-heading"
              className="kavis-font-serif mt-2 text-[1.85rem] font-semibold leading-[1.1] tracking-[-0.015em] text-[#ffffff] text-balance sm:mt-3 sm:text-[clamp(2.5rem,4.6vw,3.75rem)] sm:leading-[1.08]"
            >
              {content.headline}
            </h1>

            <p className="mt-3 max-w-lg text-[0.84rem] leading-[1.6] text-[#efeae1] sm:mt-5 sm:text-[1.0625rem] sm:leading-[1.68]">
              {content.subheadline}
            </p>

            <div className="mt-5 sm:mt-8">
              <Link
                href={content.primaryCta.href}
                className="inline-flex min-h-[42px] items-center justify-center rounded-full bg-[#5c614c] px-6 py-2.5 text-[0.84rem] font-medium text-[#f9f7f2] transition-colors duration-200 hover:bg-[#494e3c] sm:min-h-[48px] sm:px-8 sm:py-3 sm:text-[0.9375rem]"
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
