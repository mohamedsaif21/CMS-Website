import Image from "next/image";
import {
  Calendar,
  Droplets,
  Home,
  Layers,
  MapPin,
  Ruler,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import type { MediaAsset, ServiceInfoIcon } from "./types/cms";

export interface CardMetaItem {
  iconKey: ServiceInfoIcon;
  label: string;
}

interface ShowcaseCardProps {
  image: MediaAsset;
  badgeLabel: string;
  title: string;
  description: string;
  location?: string;
  metaItems?: CardMetaItem[];
  ctaLabel: string;
  onCtaClick: (trigger: HTMLElement) => void;
}

function MetaIcon({ iconKey }: { iconKey: ServiceInfoIcon }) {
  const cls = "h-3.5 w-3.5 shrink-0 text-[var(--kavis-ink-on-dark-muted)]";
  switch (iconKey) {
    case "home":
      return <Home className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "layers":
      return <Layers className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "shield":
      return <ShieldCheck className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "wrench":
      return <Wrench className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "droplets":
      return <Droplets className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "ruler":
      return <Ruler className={cls} strokeWidth={1.7} aria-hidden="true" />;
    case "calendar":
      return <Calendar className={cls} strokeWidth={1.7} aria-hidden="true" />;
  }
}

/**
 * Reusable property-card-inspired component shared identically by
 * ServicesSection and ProjectsSection.
 * Uses solid-translucent scrims (no backdrop-blur on small badges) to prevent
 * GPU compositing flicker while keeping crisp high-contrast readability.
 */
export function ShowcaseCard({
  image,
  badgeLabel,
  title,
  description,
  location,
  metaItems,
  ctaLabel,
  onCtaClick,
}: ShowcaseCardProps) {
  const hasMeta = Boolean(metaItems && metaItems.length > 0);

  return (
    <article className="relative flex aspect-[4/4.65] min-h-[430px] w-full flex-col justify-between overflow-hidden rounded-[26px] border border-[var(--kavis-border)] bg-[var(--kavis-scrim)] shadow-sm transition-colors duration-200 hover:border-[var(--kavis-border-strong)]">
      {/* Full-bleed rounded architectural photography */}
      <Image
        src={image.src}
        alt={image.alt}
        fill
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
        className="object-cover"
      />

      {/* Subtle top gradient for crisp category badge contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[var(--kavis-scrim)]/45 to-transparent"
      />

      {/* Soft dark bottom gradient overlay for crisp white text */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[66%] bg-gradient-to-t from-[var(--kavis-scrim)]/95 via-[var(--kavis-scrim)]/78 via-48% to-transparent"
      />

      {/* Top-left small category badge */}
      <div className="relative z-10 p-4 sm:p-5">
        <span className="inline-flex items-center rounded-full border border-white/20 bg-[var(--kavis-scrim)]/75 px-3.5 py-1.5 text-[0.75rem] font-medium leading-none text-[var(--kavis-surface)]">
          {badgeLabel}
        </span>
      </div>

      {/* Bottom aligned content stack */}
      <div className="relative z-10 px-5 pt-10 pb-5 sm:px-6 sm:pb-6">
        <h3 className="kavis-font-serif text-[1.35rem] font-medium leading-[1.24] text-[var(--kavis-surface)] sm:text-[1.45rem]">
          {title}
        </h3>

        {location && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[0.8125rem] text-[var(--kavis-ink-on-dark-muted)]">
            <MapPin
              className="h-3.5 w-3.5 shrink-0 text-[var(--kavis-ink-on-dark-muted)]"
              aria-hidden="true"
            />
            <span>{location}</span>
          </p>
        )}

        <p className="mt-2 line-clamp-2 text-[0.875rem] leading-[1.58] text-[var(--kavis-ink-on-dark-muted)]">
          {description}
        </p>

        {hasMeta && (
          <ul className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/20 pt-3 text-[0.78rem] text-[var(--kavis-ink-on-dark)]">
            {metaItems!.map((item) => (
              <li key={item.label} className="inline-flex items-center gap-1.5">
                <MetaIcon iconKey={item.iconKey} />
                <span>{item.label}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-4">
          <button
            type="button"
            onClick={(e) => onCtaClick(e.currentTarget)}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-full bg-[var(--kavis-surface)] px-5 py-2.5 text-[0.875rem] font-medium text-[var(--kavis-ink)] transition-colors duration-200 hover:bg-[var(--kavis-surface-hover)]"
          >
            {ctaLabel}
          </button>
        </div>
      </div>
    </article>
  );
}
