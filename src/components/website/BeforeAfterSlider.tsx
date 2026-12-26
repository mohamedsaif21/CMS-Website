"use client";

import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import Image from "next/image";
import { MoveHorizontal } from "lucide-react";
import type { BeforeAfterComparison } from "./types/cms";

interface BeforeAfterSliderProps {
  comparison: BeforeAfterComparison;
}

/**
 * Clean, borderless interactive Before & After comparison slider.
 * Two matching landscape images, vertical draggable divider, circular handle
 * with left/right arrows, simple BEFORE/AFTER labels, zero outer card frame
 * and zero captions/descriptions below.
 */
export function BeforeAfterSlider({ comparison }: BeforeAfterSliderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);

  const updateFromClientX = useCallback((clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const raw = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(4, Math.min(96, raw)));
  }, []);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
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

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 4;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setPosition((prev) => Math.max(4, prev - step));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setPosition((prev) => Math.min(96, prev + step));
    } else if (event.key === "Home") {
      event.preventDefault();
      setPosition(4);
    } else if (event.key === "End") {
      event.preventDefault();
      setPosition(96);
    }
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative aspect-[16/10] w-full cursor-ew-resize select-none overflow-hidden rounded-[22px] bg-[#1e1d1a] touch-none"
    >
      {/* After Image */}
      <Image
        src={comparison.afterImage.src}
        alt={comparison.afterImage.alt}
        fill
        sizes="(max-width: 1024px) 100vw, 58vw"
        className="pointer-events-none object-cover"
        draggable={false}
      />

      {/* Before Image (clipped left of divider) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <Image
          src={comparison.beforeImage.src}
          alt={comparison.beforeImage.alt}
          fill
          sizes="(max-width: 1024px) 100vw, 58vw"
          className="object-cover"
          draggable={false}
        />
      </div>

      {/* Simple BEFORE / AFTER Labels Inside Image */}
      <span className="pointer-events-none absolute top-4 left-4 z-10 rounded-full bg-[#1b1a17]/75 px-3.5 py-1 text-[0.75rem] font-medium tracking-[0.06em] text-[#ffffff] uppercase">
        {comparison.beforeLabel}
      </span>
      <span className="pointer-events-none absolute top-4 right-4 z-10 rounded-full bg-[#1b1a17]/75 px-3.5 py-1 text-[0.75rem] font-medium tracking-[0.06em] text-[#ffffff] uppercase">
        {comparison.afterLabel}
      </span>

      {/* Vertical Draggable Divider & Circular Handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Compare before and after renovation"
        aria-valuemin={4}
        aria-valuemax={96}
        aria-valuenow={Math.round(position)}
        onKeyDown={handleKeyDown}
        style={{ left: `${position}%` }}
        className="absolute top-0 bottom-0 z-20 -translate-x-1/2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5bc73]"
      >
        <div className="mx-auto h-full w-[2px] bg-[#e5bc73]" />
        <div className="absolute top-1/2 left-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#e5bc73] bg-[#161513] text-[#e5bc73] shadow-md sm:h-13 sm:w-13">
          <MoveHorizontal className="h-5 w-5" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
