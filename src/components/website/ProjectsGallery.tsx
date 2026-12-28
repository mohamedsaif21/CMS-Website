"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { MediaAsset } from "./types/cms";

interface ProjectsGalleryProps {
  images: MediaAsset[];
  headingAs?: "h1" | "h2";
}

/**
 * Clean image-only Projects gallery for the homepage directly after Services.
 * Zero descriptions, zero locations, zero stats, zero badges, zero buttons.
 * Clicking any photo opens a simple photo-only lightbox for clear viewing.
 */
export function ProjectsGallery({ images, headingAs = "h2" }: ProjectsGalleryProps) {
  const HeadingTag = headingAs;
  const [selectedImage, setSelectedImage] = useState<MediaAsset | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const lastTriggerRef = useRef<HTMLElement | null>(null);

  const openPhoto = (image: MediaAsset, trigger: HTMLElement) => {
    lastTriggerRef.current = trigger;
    setSelectedImage(image);
  };

  const closePhoto = () => {
    setSelectedImage(null);
    window.requestAnimationFrame(() => {
      lastTriggerRef.current?.focus();
    });
  };

  useEffect(() => {
    if (!selectedImage) return;
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedImage(null);
        window.requestAnimationFrame(() => {
          lastTriggerRef.current?.focus();
        });
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [selectedImage]);

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="bg-[var(--kavis-bg)] px-4 py-10 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <HeadingTag
            id="projects-heading"
            className="kavis-h2-section text-[var(--kavis-ink)]"
          >
            Projects
          </HeadingTag>
        </FadeIn>

        {/* Responsive landscape image-only gallery: 1-col mobile, 2-col tablet, 3x3 desktop */}
        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {images.map((image, index) => (
            <FadeIn key={`${image.alt}-${index}`} delayMs={(index % 3) * 50}>
              <button
                type="button"
                onClick={(e) => openPhoto(image, e.currentTarget)}
                aria-label={`View larger image: ${image.alt}`}
                className="relative block aspect-[16/10] w-full overflow-hidden rounded-[16px] bg-[var(--kavis-bg-muted)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] sm:rounded-[20px]"
              >
                <Image
                  src={image.src}
                  alt={image.alt}
                  fill
                  unoptimized
                  sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                  className="object-cover"
                />
              </button>
            </FadeIn>
          ))}
        </div>
      </div>

      {/* Minimal Photo-Only Lightbox */}
      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Project photograph preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--kavis-scrim)]/85 p-4 sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePhoto();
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

          <div className="relative aspect-[16/10] w-full max-w-5xl overflow-hidden rounded-[20px] bg-[var(--kavis-scrim)]">
            <Image
              src={selectedImage.src}
              alt={selectedImage.alt}
              fill
              unoptimized
              sizes="(max-width: 1280px) 100vw, 1024px"
              className="object-cover"
            />
          </div>
        </div>
      )}
    </section>
  );
}
