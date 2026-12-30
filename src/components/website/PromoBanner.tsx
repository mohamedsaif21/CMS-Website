"use client";

import type { CSSProperties, MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { FadeIn } from "./FadeIn";
import type { PromoBannerItem } from "./types/cms";

interface PromoBannerProps {
  banners: PromoBannerItem[];
}

/**
 * Clean side-by-side image-only promotional banner row inspired by the
 * supplied reference layout:
 * - No overlaid headings, descriptions, buttons, or padded card boxes.
 * - Left banner (~36% desktop) + wide right banner (~64% desktop), rounded-2xl.
 * - Drop designed graphic banners straight into `public/images/website/banners/`
 *   without touching markup. Each banner links cleanly to its configured CTA href.
 */
export function PromoBanner({ banners }: PromoBannerProps) {
  if (banners.length === 0) return null;

  const handleBannerClick = (
    event: MouseEvent<HTMLAnchorElement>,
    href: string
  ) => {
    if (!href.startsWith("/#")) return;
    const targetId = href.slice(2);
    const target = document.getElementById(targetId);
    if (!target) return;

    event.preventDefault();
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    target.scrollIntoView({
      behavior: prefersReducedMotion ? "auto" : "smooth",
      block: "start",
    });
  };

  const isSingle = banners.length === 1;

  return (
    <section
      aria-label="Promotional banners"
      className="bg-[var(--kavis-bg)] pb-[var(--kavis-section-py)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <div
            className={`grid grid-cols-1 gap-3.5 sm:gap-4 ${
              isSingle ? "" : "sm:grid-cols-2 lg:grid-cols-[36fr_64fr]"
            }`}
          >
            {banners.map((banner, index) => {
              const isWideRight = !isSingle && index % 2 === 1;

              return (
                <Link
                  key={banner.id}
                  href={banner.ctaHref}
                  aria-label={banner.heading}
                  onClick={(e) => handleBannerClick(e, banner.ctaHref)}
                  className={`group relative block w-full overflow-hidden rounded-2xl border border-[var(--kavis-border)] bg-[var(--kavis-bg-muted)] transition-colors duration-200 hover:border-[var(--kavis-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] ${
                    isSingle
                      ? "aspect-[16/9] sm:aspect-[21/9]"
                      : isWideRight
                        ? "aspect-[16/9] sm:aspect-auto sm:h-[260px] lg:h-[320px] xl:h-[360px]"
                        : "aspect-[4/3] sm:aspect-auto sm:h-[260px] lg:h-[320px] xl:h-[360px]"
                  }`}
                >
                  <Image
                    src={banner.image.src}
                    alt={banner.image.alt}
                    fill
                    unoptimized
                    loading="eager"
                    sizes={
                      isSingle
                        ? "(max-width: 1280px) 100vw, 1280px"
                        : isWideRight
                          ? "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 64vw"
                          : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 36vw"
                    }
                    className="kavis-img-focal object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none"
                    style={
                      {
                        objectFit: banner.image.objectFit ?? "cover",
                        "--img-pos-desktop":
                          banner.image.objectPosition ?? "50% 50%",
                        "--img-pos-mobile":
                          banner.image.mobileObjectPosition ??
                          banner.image.objectPosition ??
                          "50% 50%",
                      } as CSSProperties
                    }
                  />
                </Link>
              );
            })}
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
