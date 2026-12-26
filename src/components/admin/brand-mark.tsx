import { cn } from "cn";

interface BrandMarkProps {
  className?: string;
}

/**
 * Geometric architectural monogram for Kavis Construction.
 * Inspired by a structural pillar and cantilevered beam forming a "K".
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
      className={cn("size-7 shrink-0", className)}
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        rx="6"
        stroke="currentColor"
        strokeWidth="1.25"
        strokeOpacity="0.28"
      />
      <path
        d="M9.5 8.5V23.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="square"
      />
      <path
        d="M21.5 8.5L13 16.5L22.25 23.5"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
    </svg>
  );
}
