"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { PromoBannerItem } from "./types/cms";

interface PromoBannerProps {
  banners: PromoBannerItem[];
}

/**
 * Manual horizontal two-poster promotional banner slider.
 * - Supports mobile finger swipe, desktop click-drag, left/right arrow controls,
 *   and small pagination dots.
 * - NO auto-play, NO continuous animation, NO whole-page horizontal overflow.
 * - Fully CMS-ready via `banners: PromoBannerItem[]`.
 */
export function PromoBanner({ banners }: PromoBannerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const dragStartRef = useRef<{ x: number; scrollLeft: number } | null>(null);

  const syncActiveSlide = useCallback(() => {
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    const index = Math.round(el.scrollLeft / el.clientWidth);
    setActiveIndex(Math.max(0, Math.min(banners.length - 1, index)));
  }, [banners.length]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    el.addEventListener("scroll", syncActiveSlide, { passive: true });
    return () => el.removeEventListener("scroll", syncActiveSlide);
  }, [syncActiveSlide]);

  const scrollToSlide = (index: number) => {
    const el = trackRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(banners.length - 1, index));
    el.scrollTo({ left: clamped * el.clientWidth, behavior: "smooth" });
    setActiveIndex(clamped);
  };

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || (event.target as HTMLElement).closest("a, button")) return;
    dragStartRef.current = { x: event.pageX, scrollLeft: el.scrollLeft };
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || !dragStartRef.current) return;
    const delta = event.pageX - dragStartRef.current.x;
    el.scrollLeft = dragStartRef.current.scrollLeft - delta;
  };

  const handleMouseUpOrLeave = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    const nearest = Math.round(el.scrollLeft / el.clientWidth);
    scrollToSlide(nearest);
  };

  const handleCtaClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("/#")) {
      event.preventDefault();
      const targetId = href.slice(2);
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  if (banners.length === 0) return null;

  return (
    <section
      aria-label="Promotional banners"
      className="bg-[#fbfaf6] px-4 pb-10 sm:px-8 sm:pb-20 lg:px-10 lg:pb-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="relative">
            {/* Horizontal snap scroll track (confined inside this section only) */}
            <div
              ref={trackRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUpOrLeave}
              onMouseLeave={handleMouseUpOrLeave}
              role="region"
              aria-roledescription="carousel"
              aria-label="Promotional offers"
              className="kavis-no-scrollbar flex cursor-grab snap-x snap-mandatory gap-4 overflow-x-auto scroll-smooth active:cursor-grabbing"
            >
              {banners.map((banner) => (
                <article
                  key={banner.id}
                  className="relative w-full shrink-0 snap-center overflow-hidden rounded-[20px] bg-[#22201c] sm:rounded-[30px]"
                >
                  <Image
                    src={banner.image.src}
                    alt={banner.image.alt}
                    fill
                    sizes="(max-width: 1280px) 100vw, 1280px"
                    className="pointer-events-none object-cover object-center"
                    draggable={false}
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#141310]/85 via-[#141310]/60 to-[#141310]/25"
                  />

                  <div className="relative z-10 flex min-h-[230px] flex-col items-start justify-center px-5 py-9 sm:min-h-[340px] sm:px-12 sm:py-14 lg:min-h-[380px] lg:px-16">
                    <h2 className="kavis-font-serif max-w-xl text-[1.5rem] font-medium leading-[1.18] text-[#ffffff] sm:text-[clamp(1.875rem,3vw,2.6rem)]">
                      {banner.heading}
                    </h2>

                    <p className="mt-2.5 max-w-md text-[0.84rem] leading-[1.58] text-[#efeae1] sm:mt-3.5 sm:max-w-lg sm:text-[1rem] sm:leading-[1.68]">
                      {banner.description}
                    </p>

                    <div className="mt-5 sm:mt-7">
                      <Link
                        href={banner.ctaHref}
                        onClick={(e) => handleCtaClick(e, banner.ctaHref)}
                        className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#ffffff] px-5 py-2 text-[0.84rem] font-medium text-[#1e1d1a] transition-colors duration-200 hover:bg-[#efeae1] sm:min-h-[46px] sm:px-7 sm:py-2.5 sm:text-[0.875rem]"
                      >
                        {banner.ctaLabel}
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Left / Right Manual Controls */}
            {banners.length > 1 && (
              <div className="mt-3.5 flex items-center justify-between gap-4 sm:mt-4">
                <div
                  className="flex items-center gap-2"
                  role="tablist"
                  aria-label="Choose promotional banner"
                >
                  {banners.map((banner, idx) => {
                    const isSelected = idx === activeIndex;
                    return (
                      <button
                        key={banner.id}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-label={`Show banner ${idx + 1}: ${banner.heading}`}
                        onClick={() => scrollToSlide(idx)}
                        className={`h-2 rounded-full transition-all duration-200 ${
                          isSelected
                            ? "w-6 bg-[#1e1d1a]"
                            : "w-2 bg-[#c8bfb0] hover:bg-[#8e8577]"
                        }`}
                      />
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => scrollToSlide(activeIndex - 1)}
                    disabled={activeIndex === 0}
                    aria-label="Previous promotional banner"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#cfc7ba] bg-[#ffffff] text-[#1e1d1a] transition-colors hover:border-[#1e1d1a] disabled:opacity-40 sm:h-10 sm:w-10"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => scrollToSlide(activeIndex + 1)}
                    disabled={activeIndex === banners.length - 1}
                    aria-label="Next promotional banner"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#cfc7ba] bg-[#ffffff] text-[#1e1d1a] transition-colors hover:border-[#1e1d1a] disabled:opacity-40 sm:h-10 sm:w-10"
                  >
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
