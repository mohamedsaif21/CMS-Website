"use client";

import { useCallback, useRef, useState, type ChangeEvent, type CSSProperties, type PointerEvent } from "react";
import Image from "next/image";
import { MoveHorizontal } from "lucide-react";
import type { BeforeAfterComparison } from "./types/cms";

interface BeforeAfterSliderProps {
  comparison: BeforeAfterComparison;
}

/**
 * Full-range (0%–100%) interactive Before & After comparison slider.
 * - Single `position` state drives image clip-path, vertical divider, and handle.
 * - Supports mouse drag, touch drag, click-to-jump, pointer events, and native
 *   controlled range input (keyboard arrows / Home / End / screen readers).
 */
export function BeforeAfterSlider({ comparison }: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [beforeError, setBeforeError] = useState(false);
  const [afterError, setAfterError] = useState(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(0, Math.min(100, raw)));
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).tagName === "INPUT") return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    updateFromClientX(event.clientX);
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(event.clientX);
  };

  const handlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setIsDragging(false);
  };

  const handleRangeChange = (event: ChangeEvent<HTMLInputElement>) => {
    setPosition(Number(event.target.value));
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative aspect-[5/4] w-full select-none touch-none sm:aspect-[4/3]"
    >
      {/* Rounded clipped image stack (exact matching dimensions) */}
      <div className="kavis-card-radius relative h-full w-full overflow-hidden border border-[var(--kavis-border)] bg-[var(--kavis-scrim)]">
        {/* After Image (Full right base layer) */}
        {afterError ? (
          <div className="flex h-full w-full items-center justify-center bg-[var(--kavis-scrim)] px-6 text-center text-sm text-[var(--kavis-border)]">
            After image unavailable
          </div>
        ) : (
          <Image
            src={comparison.afterImage.src}
            alt={comparison.afterImage.alt}
            fill
            unoptimized
            onError={() => setAfterError(true)}
            sizes="(max-width: 1024px) 100vw, 58vw"
            className="kavis-img-focal pointer-events-none"
            style={
              {
                objectFit: comparison.afterImage.objectFit ?? "cover",
                "--img-pos-desktop": comparison.afterImage.objectPosition ?? "50% 98%",
                "--img-pos-mobile":
                  comparison.afterImage.mobileObjectPosition ??
                  comparison.afterImage.objectPosition ??
                  "50% 98%",
              } as CSSProperties
            }
            draggable={false}
          />
        )}

        {/* Before Image (Full left layer clipped to exact divider percentage) */}
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {beforeError ? (
            <div className="flex h-full w-full items-center justify-center bg-[var(--kavis-scrim)] px-6 text-center text-sm text-[var(--kavis-border)]">
              Before image unavailable
            </div>
          ) : (
            <Image
              src={comparison.beforeImage.src}
              alt={comparison.beforeImage.alt}
              fill
              unoptimized
              onError={() => setBeforeError(true)}
              sizes="(max-width: 1024px) 100vw, 58vw"
              className="kavis-img-focal"
              style={
                {
                  objectFit: comparison.beforeImage.objectFit ?? "cover",
                  "--img-pos-desktop": comparison.beforeImage.objectPosition ?? "50% 98%",
                  "--img-pos-mobile":
                    comparison.beforeImage.mobileObjectPosition ??
                    comparison.beforeImage.objectPosition ??
                    "50% 98%",
                } as CSSProperties
              }
              draggable={false}
            />
          )}
        </div>

        {/* Simple BEFORE / AFTER Labels Inside Image */}
        <span className="pointer-events-none absolute top-4 left-4 z-10 rounded-full bg-[var(--kavis-scrim)]/75 px-3.5 py-1 text-[0.75rem] font-medium tracking-[0.06em] text-[var(--kavis-surface)] uppercase">
          {comparison.beforeLabel}
        </span>
        <span className="pointer-events-none absolute top-4 right-4 z-10 rounded-full bg-[var(--kavis-scrim)]/75 px-3.5 py-1 text-[0.75rem] font-medium tracking-[0.06em] text-[var(--kavis-surface)] uppercase">
          {comparison.afterLabel}
        </span>

        {/* Vertical divider line synced to exact position */}
        <div
          aria-hidden="true"
          style={{ left: `${position}%` }}
          className="pointer-events-none absolute top-0 bottom-0 z-20 w-[2px] -translate-x-1/2 bg-[var(--kavis-gold)]"
        />
      </div>

      {/* Circular drag handle (unclipped so it stays completely visible at 0% and 100%) */}
      <div
        aria-hidden="true"
        style={{ left: `${position}%` }}
        className="pointer-events-none absolute top-1/2 z-20 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[var(--kavis-gold)] bg-[var(--kavis-navy)] text-[var(--kavis-gold)] sm:h-12 sm:w-12"
      >
        <MoveHorizontal className="h-5 w-5" />
      </div>

      {/* Accessible controlled full-width range input (0–100%) */}
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={Math.round(position)}
        onChange={handleRangeChange}
        aria-label="Compare before and after renovation"
        className="peer absolute inset-0 z-30 h-full w-full cursor-ew-resize appearance-none bg-transparent opacity-0 touch-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none kavis-card-radius absolute inset-0 z-30 ring-2 ring-transparent peer-focus-visible:ring-[var(--kavis-navy)] peer-focus-visible:ring-offset-2"
      />
    </div>
  );
}
