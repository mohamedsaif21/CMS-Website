"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { FadeIn } from "./FadeIn";
import type { PromoBannerItem } from "./types/cms";

interface PromoBannerProps {
  banners: PromoBannerItem[];
}

const AUTO_PLAY_INTERVAL_MS = 4500;

/**
 * Auto-playing & manually controllable horizontal promotional banner slider.
 * - Centered pagination dots only (dark elongated pill for active, light-grey dot for inactive).
 * - No left/right arrow buttons.
 * - Cycles smoothly every 4.5s; pauses on hover, focus, drag, or touch, and resets timer after interaction.
 * - Respects `prefers-reduced-motion: reduce` (no auto-rotation, instant slide change).
 */
export function PromoBanner({ banners }: PromoBannerProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragStartRef = useRef<{ x: number; scrollLeft: number } | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [timerResetKey, setTimerResetKey] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setPrefersReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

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

  const scrollToSlide = useCallback(
    (index: number, resetTimer = false) => {
      const el = trackRef.current;
      if (!el || banners.length === 0) return;
      const wrapped = ((index % banners.length) + banners.length) % banners.length;
      el.scrollTo({
        left: wrapped * el.clientWidth,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      setActiveIndex(wrapped);
      if (resetTimer) {
        setTimerResetKey((prev) => prev + 1);
      }
    },
    [banners.length, prefersReducedMotion],
  );

  useEffect(() => {
    if (banners.length <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      const nextIndex = (activeIndex + 1) % banners.length;
      scrollToSlide(nextIndex, false);
    }, AUTO_PLAY_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [activeIndex, banners.length, isPaused, prefersReducedMotion, scrollToSlide, timerResetKey]);

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || (event.target as HTMLElement).closest("a, button")) return;
    dragStartRef.current = { x: event.pageX, scrollLeft: el.scrollLeft };
    setIsPaused(true);
  };

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el || !dragStartRef.current) return;
    const delta = event.pageX - dragStartRef.current.x;
    el.scrollLeft = dragStartRef.current.scrollLeft - delta;
  };

  const handleMouseUp = () => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    const el = trackRef.current;
    if (!el || el.clientWidth === 0) return;
    const nearest = Math.round(el.scrollLeft / el.clientWidth);
    scrollToSlide(nearest, true);
  };

  const handleMouseLeave = () => {
    if (dragStartRef.current) {
      dragStartRef.current = null;
      const el = trackRef.current;
      if (el && el.clientWidth > 0) {
        const nearest = Math.round(el.scrollLeft / el.clientWidth);
        scrollToSlide(nearest, true);
      }
    }
    setIsPaused(false);
  };

  const handleTouchStart = () => {
    setIsPaused(true);
  };

  const handleTouchEnd = () => {
    setTimerResetKey((prev) => prev + 1);
    setIsPaused(false);
  };

  const handleCtaClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (href.startsWith("/#")) {
      event.preventDefault();
      const targetId = href.slice(2);
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({
          behavior: prefersReducedMotion ? "auto" : "smooth",
          block: "start",
        });
      }
    }
  };

  if (banners.length === 0) return null;

  return (
    <section
      aria-label="Promotional banners"
      className="bg-[var(--kavis-bg)] pb-[var(--kavis-section-py)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <div
            className="relative"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={handleMouseLeave}
            onFocus={() => setIsPaused(true)}
            onBlur={() => setIsPaused(false)}
          >
            {/* Horizontal snap scroll track (exact full-width slides for clean alignment) */}
            <div
              ref={trackRef}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              role="region"
              aria-roledescription="carousel"
              aria-label="Promotional offers"
              className={`kavis-no-scrollbar flex cursor-grab snap-x snap-mandatory overflow-x-auto active:cursor-grabbing ${
                prefersReducedMotion ? "" : "scroll-smooth"
              }`}
            >
              {banners.map((banner) => (
                <article
                  key={banner.id}
                  className="kavis-card-radius w-full shrink-0 snap-center overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-bg-muted)] p-5 sm:p-8 lg:p-10"
                >
                  <div className="kavis-grid-gap grid grid-cols-1 items-center lg:grid-cols-2">
                    <div className="max-w-xl">
                      <h2 className="kavis-h2-section text-[var(--kavis-ink)]">
                        {banner.heading}
                      </h2>

                      <p className="kavis-body mt-3 text-[var(--kavis-ink-secondary)] sm:mt-4">
                        {banner.description}
                      </p>

                      <div className="mt-[var(--kavis-heading-gap)]">
                        <Link
                          href={banner.ctaHref}
                          onClick={(e) => handleCtaClick(e, banner.ctaHref)}
                          className="kavis-btn kavis-btn-text inline-flex items-center justify-center rounded-full bg-[var(--kavis-navy)] px-7 py-3 text-[var(--kavis-surface)] transition-colors duration-200 hover:bg-[var(--kavis-navy-hover)]"
                        >
                          {banner.ctaLabel}
                        </Link>
                      </div>
                    </div>

                    <div className="kavis-card-radius relative aspect-[16/10] w-full overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-surface)]">
                      <Image
                        src={banner.image.src}
                        alt={banner.image.alt}
                        fill
                        unoptimized
                        loading="eager"
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="kavis-img-focal pointer-events-none object-cover"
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
                        draggable={false}
                      />
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Centered Pagination Dots (no arrow buttons) */}
            {banners.length > 1 && (
              <div
                className="mt-4 flex items-center justify-center gap-1.5 sm:mt-5"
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
                      onClick={() => scrollToSlide(idx, true)}
                      className="flex h-6 items-center justify-center px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--kavis-navy)]/40 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--kavis-bg)] rounded-full"
                    >
                      <span
                        aria-hidden="true"
                        className={`block h-2 rounded-full transition-all duration-300 ${
                          isSelected
                            ? "w-7 bg-[var(--kavis-navy)]"
                            : "w-2 bg-[var(--kavis-dot-inactive)] hover:bg-[var(--kavis-dot-inactive-hover)]"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
