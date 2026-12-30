"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import Link from "next/link";
import { websiteImages } from "./data/websiteImages";
import type { HeroContent, MediaAsset } from "./types/cms";

interface HeroSectionProps {
  content: HeroContent;
}

const CURVED_PANORAMA_PATH = "M 0,0 Q 0.5,0.16 1,0 L 1,1 Q 0.5,0.84 0,1 Z";

/**
 * Centered editorial hero above a full-width curved panoramic 3-panel gallery.
 * - Top & bottom concave curves applied to the outer viewport via SVG clipPath
 *   so the curved boundaries stay stationary while images glide smoothly inside.
 * - Scroll-driven horizontal motion moves right-to-left proportionally as the
 *   user scrolls downward and reverses naturally when scrolling upward.
 * - No autoplay, no infinite loop, no card borders/shadows/rounded panel corners.
 * - Honors `prefers-reduced-motion` by displaying a static centered 3-panel view.
 */
export function HeroSection({ content }: HeroSectionProps) {
  const rawId = useId();
  const clipPathId = `kavis-hero-curve-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const sectionRef = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [failedPanels, setFailedPanels] = useState<ReadonlySet<number>>(
    () => new Set()
  );

  // Use dedicated centralized heroGallery slots from websiteImages.ts while
  // honoring any future CMS override passed via `content.backgroundImage`.
  const hasCustomCmsHero =
    content.backgroundImage.src !== websiteImages.home.hero.src;
  const centerPanel: MediaAsset = hasCustomCmsHero
    ? content.backgroundImage
    : websiteImages.home.heroGallery.center;

  const panels: ReadonlyArray<MediaAsset> = [
    websiteImages.home.heroGallery.left,
    centerPanel,
    websiteImages.home.heroGallery.right,
  ];

  const handlePanelError = (index: number) => {
    setFailedPanels((prev) => {
      if (prev.has(index)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(index);
      return next;
    });
  };

  // Track prefers-reduced-motion preference dynamically.
  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(mediaQuery.matches);

    updatePreference();
    mediaQuery.addEventListener("change", updatePreference);
    return () => mediaQuery.removeEventListener("change", updatePreference);
  }, []);

  // Scroll-driven horizontal translation (proportional, GPU-composited).
  useEffect(() => {
    const track = trackRef.current;
    const viewport = viewportRef.current;
    const section = sectionRef.current;

    if (!track || !viewport || !section) {
      return;
    }

    if (reducedMotion) {
      track.style.transform = "translate3d(0px, 0px, 0px)";
      return;
    }

    let rafId: number | null = null;

    const applyPosition = () => {
      rafId = null;

      const maxShift = Math.max(0, track.scrollWidth - viewport.clientWidth);
      if (maxShift === 0) {
        track.style.transform = "translate3d(0px, 0px, 0px)";
        return;
      }

      const rect = section.getBoundingClientRect();
      const scrollY = window.scrollY;
      const sectionTopDoc = rect.top + scrollY;
      const sectionHeight = Math.max(1, rect.height);

      // Start gliding gently as soon as the user scrolls downward past the
      // top of the hero, completing full travel as the hero exits the viewport.
      const startY = Math.max(0, sectionTopDoc - 80);
      const travelDistance = Math.max(1, sectionHeight * 0.95);
      const rawProgress = (scrollY - startY) / travelDistance;
      const progress = Math.min(1, Math.max(0, rawProgress));

      const translateX = -progress * maxShift;
      track.style.transform = `translate3d(${translateX.toFixed(2)}px, 0px, 0px)`;
    };

    const scheduleUpdate = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyPosition);
      }
    };

    applyPosition();
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate, { passive: true });

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("scroll", scheduleUpdate);
      window.removeEventListener("resize", scheduleUpdate);
    };
  }, [reducedMotion]);

  return (
    <section
      ref={sectionRef}
      id="home"
      aria-labelledby="hero-heading"
      className="relative overflow-x-clip bg-[var(--kavis-bg-muted)] pt-12 pb-12 sm:pt-16 sm:pb-16 lg:pt-20 lg:pb-20"
    >
      {/* Centered Editorial Copy & CTAs */}
      <div className="kavis-container">
        <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
          <p className="kavis-eyebrow">{content.categoryLabel}</p>

          <h1
            id="hero-heading"
            className="kavis-h1-hero mt-3 text-balance text-[var(--kavis-ink)]"
          >
            {content.headline}
          </h1>

          <p className="kavis-body mt-4 max-w-2xl text-[var(--kavis-ink-secondary)] sm:mt-5">
            {content.subheadline}
          </p>

          <div className="mt-[var(--kavis-heading-gap)] flex w-full flex-col items-stretch justify-center gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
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
      </div>

      {/* Inline SVG clipPath definition — concave top & bottom curves */}
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute h-0 w-0 overflow-hidden"
      >
        <defs>
          <clipPath id={clipPathId} clipPathUnits="objectBoundingBox">
            <path d={CURVED_PANORAMA_PATH} />
          </clipPath>
        </defs>
      </svg>

      {/* Full-Width Curved Panoramic 3-Panel Image Gallery */}
      <div
        ref={viewportRef}
        className="relative mt-10 w-full overflow-hidden bg-[var(--kavis-surface)] sm:mt-12 lg:mt-14"
        style={{ clipPath: `url(#${clipPathId})` }}
      >
        <div
          ref={trackRef}
          className={`grid h-[240px] grid-cols-[1fr_1.12fr_1fr] gap-2 bg-[var(--kavis-surface)] will-change-transform sm:h-[320px] sm:gap-2.5 md:h-[380px] lg:h-[450px] lg:gap-3 xl:h-[500px] ${
            reducedMotion
              ? "w-full"
              : "w-[132%] sm:w-[126%] lg:w-[122%]"
          }`}
        >
          {panels.map((image, index) => {
            const resolvedSrc = failedPanels.has(index)
              ? websiteImages.home.hero.src
              : image.src;

            return (
              <div
                key={`hero-panel-${index}`}
                className="relative h-full w-full overflow-hidden bg-[var(--kavis-bg-muted)]"
              >
                <Image
                  src={resolvedSrc}
                  alt={image.alt}
                  fill
                  unoptimized
                  priority={index === 1}
                  loading={index === 1 ? undefined : "eager"}
                  onError={() => handlePanelError(index)}
                  sizes={
                    index === 1
                      ? "(max-width: 640px) 50vw, (max-width: 1024px) 46vw, 44vw"
                      : "(max-width: 640px) 46vw, (max-width: 1024px) 42vw, 40vw"
                  }
                  className="kavis-img-focal object-cover"
                  style={
                    {
                      objectFit: image.objectFit ?? "cover",
                      "--img-pos-desktop": image.objectPosition ?? "50% 50%",
                      "--img-pos-mobile":
                        image.mobileObjectPosition ??
                        image.objectPosition ??
                        "50% 50%",
                    } as CSSProperties
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
