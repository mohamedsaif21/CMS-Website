"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { X } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { MediaAsset } from "./types/cms";

interface ProjectsGalleryProps {
  images: MediaAsset[];
}

/**
 * Clean image-only Projects gallery for the homepage directly after Services.
 * Zero descriptions, zero locations, zero stats, zero badges, zero buttons.
 * Clicking any photo opens a simple photo-only lightbox for clear viewing.
 */
export function ProjectsGallery({ images }: ProjectsGalleryProps) {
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
      className="bg-[#fbfaf6] px-4 py-10 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <h2
            id="projects-heading"
            className="kavis-font-serif text-[1.5rem] font-medium leading-[1.2] text-[#1e1d1a] sm:text-[clamp(1.875rem,2.7vw,2.25rem)]"
          >
            Projects
          </h2>
        </FadeIn>

        {/* Responsive landscape image-only gallery: 1-col mobile, 2-col tablet, 3x3 desktop */}
        <div className="mt-6 grid grid-cols-1 gap-3.5 sm:mt-10 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {images.map((image, index) => (
            <FadeIn key={`${image.alt}-${index}`} delayMs={(index % 3) * 50}>
              <button
                type="button"
                onClick={(e) => openPhoto(image, e.currentTarget)}
                aria-label={`View larger image: ${image.alt}`}
                className="relative block aspect-[16/10] w-full overflow-hidden rounded-[16px] bg-[#eae3d7] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8e6d51] sm:rounded-[20px]"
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141311]/85 p-4 sm:p-8"
          onClick={(e) => {
            if (e.target === e.currentTarget) closePhoto();
          }}
        >
          <button
            ref={closeBtnRef}
            type="button"
            onClick={closePhoto}
            aria-label="Close photograph preview"
            className="absolute top-4 right-4 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[#fbfaf6] text-[#1e1d1a] transition-colors hover:bg-[#ffffff]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="relative aspect-[16/10] w-full max-w-5xl overflow-hidden rounded-[20px] bg-[#1e1d1a]">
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
