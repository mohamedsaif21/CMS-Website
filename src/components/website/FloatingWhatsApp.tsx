import { cn } from "cn";

interface FloatingWhatsAppProps {
  phone: string;
  message?: string;
  className?: string;
}

const DEFAULT_MESSAGE =
  "Hello KAVI'S Construction and Renovation, I would like to enquire about a renovation project.";

/**
 * Recognizable WhatsApp glyph (inline SVG — zero extra dependencies).
 */
function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={cn("h-5 w-5 shrink-0", className)}
    >
      <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2Zm5.8 14.07c-.24.68-1.42 1.3-1.96 1.38-.5.08-1.13.11-1.82-.11-.42-.13-.96-.31-1.65-.61-2.9-1.25-4.79-4.18-4.94-4.38-.14-.2-1.18-1.57-1.18-3s.75-2.13 1.01-2.42c.27-.29.58-.36.77-.36h.56c.18 0 .42-.07.66.5.24.58.82 2 .89 2.15.07.14.12.31.02.5-.1.2-.14.31-.29.48-.14.17-.3.38-.43.51-.14.14-.29.3-.13.58.17.29.75 1.23 1.61 1.99 1.11.99 2.04 1.3 2.33 1.44.29.14.46.12.63-.07.17-.2.72-.84.91-1.13.2-.29.39-.24.66-.14.27.1 1.71.81 2 .95.29.14.48.22.55.34.07.12.07.68-.17 1.36Z" />
    </svg>
  );
}

export function buildWhatsAppUrl(
  phone: string,
  message: string = DEFAULT_MESSAGE
): string | null {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 8) {
    return null;
  }

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Phase 6.6 — Reusable Floating WhatsApp Action.
 * - Mounted once in `src/app/(website)/layout.tsx` (never rendered on `/admin`).
 * - Circular icon-only button on mobile (`< sm`), pill with label on `sm+`.
 * - Layered at `z-30` (below sticky header `z-40` and all modal overlays `z-50`).
 * - Uses safe-area insets and subtle reduced-motion-safe hover transition.
 */
export function FloatingWhatsApp({
  phone,
  message = DEFAULT_MESSAGE,
  className,
}: FloatingWhatsAppProps) {
  const href = buildWhatsAppUrl(phone, message);

  if (!href) {
    return null;
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp with KAVI'S Construction and Renovation (opens in a new tab)"
      className={cn(
        "fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#128C7E] text-white shadow-md shadow-black/15 transition-[background-color,transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:bg-[#0E7468] hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:right-[max(1.5rem,env(safe-area-inset-right))] sm:bottom-[max(1.5rem,env(safe-area-inset-bottom))] sm:h-12 sm:w-auto sm:gap-2.5 sm:px-5",
        className
      )}
    >
      <WhatsAppIcon className="h-[22px] w-[22px] sm:h-5 sm:w-5" />
      <span className="hidden text-[0.875rem] font-medium whitespace-nowrap sm:inline">
        Chat on WhatsApp
      </span>
    </a>
  );
}
