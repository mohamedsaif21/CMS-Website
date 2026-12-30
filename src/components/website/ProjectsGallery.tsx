"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import { useModalA11y } from "./useModalA11y";
import type { MediaAsset } from "./types/cms";

interface ProjectsGalleryProps {
  images: MediaAsset[];
  headingAs?: "h1" | "h2";
}

const MOSAIC_SIZE = 7;

function buildMosaicOffsets(total: number): number[] {
  if (total <= MOSAIC_SIZE) {
    return [0];
  }

  const maxOffset = total - MOSAIC_SIZE;
  const offsets: number[] = [0];

  for (let next = MOSAIC_SIZE; next < maxOffset; next += MOSAIC_SIZE) {
    offsets.push(next);
  }

  if (offsets[offsets.length - 1] !== maxOffset) {
    offsets.push(maxOffset);
  }

  return offsets;
}

interface MosaicTileProps {
  image: MediaAsset;
  sizes: string;
  priority?: boolean;
  className?: string;
  onClick: (trigger: HTMLElement) => void;
}

function MosaicTile({
  image,
  sizes,
  priority = false,
  className = "",
  onClick,
}: MosaicTileProps) {
  return (
    <button
      type="button"
      onClick={(e) => onClick(e.currentTarget)}
      aria-label={`View larger image: ${image.alt}`}
      className={`group relative block w-full overflow-hidden rounded-[16px] border border-[var(--kavis-border)] bg-[var(--kavis-bg-muted)] transition-colors duration-200 hover:border-[var(--kavis-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] sm:rounded-[18px] ${className}`}
    >
      <Image
        src={image.src}
        alt={image.alt}
        fill
        unoptimized
        priority={priority}
        sizes={sizes}
        className="kavis-img-focal object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        style={
          {
            objectFit: image.objectFit ?? "cover",
            "--img-pos-desktop": image.objectPosition ?? "50% 50%",
            "--img-pos-mobile":
              image.mobileObjectPosition ?? image.objectPosition ?? "50% 50%",
          } as CSSProperties
        }
      />
    </button>
  );
}

/**
 * Editorial asymmetric 3-column bento mosaic Projects gallery.
 * Desktop layout:
 * - Column 1 (~28%): 2 stacked photos (top shorter, bottom taller)
 * - Column 2 (~28%): 3 stacked photos (top & middle compact, bottom taller)
 * - Column 3 (~44%): 2 stacked photos (dominant tall hero top, wide landscape bottom)
 * Centered subtle `<` `>` arrows below cycle cleanly through all project photos
 * while keeping every 7-photo mosaic frame completely balanced.
 */
export function ProjectsGallery({
  images,
  headingAs = "h2",
}: ProjectsGalleryProps) {
  const HeadingTag = headingAs;
  const [slideIndex, setSlideIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const offsets = useMemo(() => buildMosaicOffsets(images.length), [images.length]);
  const totalSlides = offsets.length;
  const safeSlideIndex = Math.min(slideIndex, Math.max(0, totalSlides - 1));
  const startOffset = offsets[safeSlideIndex] ?? 0;

  const visibleImages = useMemo(() => {
    if (images.length <= MOSAIC_SIZE) {
      return images;
    }
    return images.slice(startOffset, startOffset + MOSAIC_SIZE);
  }, [images, startOffset]);

  const selectedImage =
    selectedIndex !== null ? (images[selectedIndex] ?? null) : null;

  const openPhoto = (globalIndex: number, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setSelectedIndex(globalIndex);
  };

  const closePhoto = useCallback(() => {
    setSelectedIndex(null);
  }, []);

  const showPrevPhoto = useCallback(() => {
    if (images.length <= 1) return;
    setSelectedIndex((prev) =>
      prev === null ? null : (prev - 1 + images.length) % images.length
    );
  }, [images.length]);

  const showNextPhoto = useCallback(() => {
    if (images.length <= 1) return;
    setSelectedIndex((prev) =>
      prev === null ? null : (prev + 1) % images.length
    );
  }, [images.length]);

  useModalA11y(
    selectedImage !== null,
    dialogRef,
    closeBtnRef,
    lastTriggerRef,
    closePhoto
  );

  const goPrevSlide = () => {
    setSlideIndex((prev) => Math.max(0, prev - 1));
  };

  const goNextSlide = () => {
    setSlideIndex((prev) => Math.min(totalSlides - 1, prev + 1));
  };

  const hasFullMosaic = visibleImages.length >= MOSAIC_SIZE;

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="kavis-section bg-[var(--kavis-bg)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <HeadingTag
            id="projects-heading"
            className="kavis-h2-section text-[var(--kavis-ink)]"
          >
            Projects
          </HeadingTag>
        </FadeIn>

        {images.length === 0 ? (
          <div className="kavis-heading-gap kavis-card-radius border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-8 text-center">
            <p className="kavis-body text-[var(--kavis-ink-secondary)]">
              Project photographs will be available soon.
            </p>
          </div>
        ) : (
          <FadeIn className="kavis-heading-gap">
            {/* Desktop Asymmetric 3-Column Bento Mosaic (7 tiles) */}
            {hasFullMosaic ? (
              <div
                key={`desktop-slide-${safeSlideIndex}`}
                className="hidden h-[560px] grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.55fr)] gap-3.5 lg:grid xl:h-[640px] xl:gap-4"
              >
                {/* Column 1 — 2 stacked photos */}
                <div className="flex h-full min-h-0 flex-col gap-3.5 xl:gap-4">
                  <MosaicTile
                    image={visibleImages[0]}
                    priority={safeSlideIndex === 0}
                    sizes="(max-width: 1280px) 28vw, 340px"
                    className="min-h-0 flex-[0.43]"
                    onClick={(trigger) => openPhoto(startOffset + 0, trigger)}
                  />
                  <MosaicTile
                    image={visibleImages[1]}
                    sizes="(max-width: 1280px) 28vw, 340px"
                    className="min-h-0 flex-[0.57]"
                    onClick={(trigger) => openPhoto(startOffset + 1, trigger)}
                  />
                </div>

                {/* Column 2 — 3 stacked photos */}
                <div className="flex h-full min-h-0 flex-col gap-3.5 xl:gap-4">
                  <MosaicTile
                    image={visibleImages[2]}
                    sizes="(max-width: 1280px) 28vw, 340px"
                    className="min-h-0 flex-[0.27]"
                    onClick={(trigger) => openPhoto(startOffset + 2, trigger)}
                  />
                  <MosaicTile
                    image={visibleImages[3]}
                    sizes="(max-width: 1280px) 28vw, 340px"
                    className="min-h-0 flex-[0.27]"
                    onClick={(trigger) => openPhoto(startOffset + 3, trigger)}
                  />
                  <MosaicTile
                    image={visibleImages[4]}
                    sizes="(max-width: 1280px) 28vw, 340px"
                    className="min-h-0 flex-[0.46]"
                    onClick={(trigger) => openPhoto(startOffset + 4, trigger)}
                  />
                </div>

                {/* Column 3 — Wide hero column (2 stacked photos) */}
                <div className="flex h-full min-h-0 flex-col gap-3.5 xl:gap-4">
                  <MosaicTile
                    image={visibleImages[5]}
                    priority={safeSlideIndex === 0}
                    sizes="(max-width: 1280px) 44vw, 560px"
                    className="min-h-0 flex-[0.65]"
                    onClick={(trigger) => openPhoto(startOffset + 5, trigger)}
                  />
                  <MosaicTile
                    image={visibleImages[6]}
                    sizes="(max-width: 1280px) 44vw, 560px"
                    className="min-h-0 flex-[0.35]"
                    onClick={(trigger) => openPhoto(startOffset + 6, trigger)}
                  />
                </div>
              </div>
            ) : (
              /* Fallback balanced grid if fewer than 7 photos exist */
              <div className="hidden grid-cols-3 gap-4 lg:grid">
                {visibleImages.map((image, idx) => (
                  <MosaicTile
                    key={`${image.src}-${idx}`}
                    image={image}
                    priority={idx < 3}
                    sizes="33vw"
                    className="aspect-[16/10]"
                    onClick={(trigger) => openPhoto(startOffset + idx, trigger)}
                  />
                ))}
              </div>
            )}

            {/* Mobile & Tablet Compact Bento Grid (zero orphan slots: 1 hero + 3 balanced pairs) */}
            <div
              key={`mobile-slide-${safeSlideIndex}`}
              className="grid grid-cols-2 gap-3 sm:gap-3.5 lg:hidden"
            >
              {visibleImages.map((image, idx) => {
                const isHeroLead = hasFullMosaic ? idx === 5 : idx === 0;
                const mobileClass = hasFullMosaic
                  ? idx === 5
                    ? "order-1 col-span-2 aspect-[16/10]"
                    : idx === 0
                      ? "order-2 aspect-[4/3]"
                      : idx === 1
                        ? "order-3 aspect-[4/3]"
                        : idx === 2
                          ? "order-4 aspect-[4/3]"
                          : idx === 3
                            ? "order-5 aspect-[4/3]"
                            : idx === 4
                              ? "order-6 aspect-[16/10]"
                              : "order-7 aspect-[16/10]"
                  : isHeroLead
                    ? "col-span-2 aspect-[16/10]"
                    : "aspect-[4/3]";

                return (
                  <MosaicTile
                    key={`${image.src}-${idx}`}
                    image={image}
                    priority={idx === 0 || (hasFullMosaic && idx === 5)}
                    sizes={isHeroLead ? "100vw" : "50vw"}
                    className={mobileClass}
                    onClick={(trigger) => openPhoto(startOffset + idx, trigger)}
                  />
                );
              })}
            </div>

            {/* Minimal Centered Pagination Arrows (<  >) */}
            {totalSlides > 1 && (
              <div className="mt-6 flex items-center justify-center gap-6 sm:mt-7">
                <button
                  type="button"
                  onClick={goPrevSlide}
                  disabled={safeSlideIndex === 0}
                  aria-label="Previous project photos"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--kavis-ink-secondary)] transition-colors duration-150 hover:bg-[var(--kavis-bg-muted)] hover:text-[var(--kavis-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="sr-only" aria-live="polite">
                  Showing project set {safeSlideIndex + 1} of {totalSlides}
                </span>
                <button
                  type="button"
                  onClick={goNextSlide}
                  disabled={safeSlideIndex === totalSlides - 1}
                  aria-label="Next project photos"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--kavis-ink-secondary)] transition-colors duration-150 hover:bg-[var(--kavis-bg-muted)] hover:text-[var(--kavis-ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] disabled:pointer-events-none disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}
          </FadeIn>
        )}
      </div>

      {/* Minimal Photo-Only Lightbox with Next/Previous browsing */}
      {selectedImage && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Project photograph preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kavis-scrim)]/85 p-4 sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePhoto();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowLeft") showPrevPhoto();
            if (e.key === "ArrowRight") showNextPhoto();
          }}
        >
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closePhoto}
            aria-label="Close photograph preview"
            className="absolute top-4 right-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--kavis-bg)] text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={showPrevPhoto}
                aria-label="Previous photograph"
                className="absolute top-1/2 left-3 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--kavis-bg)]/90 text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)] sm:left-6"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={showNextPhoto}
                aria-label="Next photograph"
                className="absolute top-1/2 right-3 z-10 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--kavis-bg)]/90 text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-surface)] sm:right-6"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          )}

          <div className="kavis-card-radius relative aspect-[16/10] w-full max-w-5xl overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-scrim)]">
            <Image
              src={selectedImage.src}
              alt={selectedImage.alt}
              fill
              unoptimized
              sizes="(max-width: 1280px) 100vw, 1024px"
              className="kavis-img-focal object-cover"
              style={
                {
                  objectFit: selectedImage.objectFit ?? "cover",
                  "--img-pos-desktop": selectedImage.objectPosition ?? "50% 50%",
                  "--img-pos-mobile":
                    selectedImage.mobileObjectPosition ??
                    selectedImage.objectPosition ??
                    "50% 50%",
                } as CSSProperties
              }
            />
          </div>
        </div>
      )}
    </section>
  );
}
