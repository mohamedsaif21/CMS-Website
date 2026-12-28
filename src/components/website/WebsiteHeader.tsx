"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Menu, X } from "lucide-react";
import { websiteImages } from "./data/websiteImages";
import type { NavItem, SiteSettings } from "./types/cms";

interface WebsiteHeaderProps {
  site: SiteSettings;
  navigation: NavItem[];
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Sticky frosted-glass header with fast, smooth single-page scrolling:
 * - Uses a lightweight rAF ease-in-out vertical scroll (350–520ms, distance-aware,
 *   cancelled immediately on new clicks or manual user scroll) so Home, About,
 *   Services, Projects, and Reviews glide swiftly beneath the sticky header.
 * - Respects prefers-reduced-motion.
 * - Uniform nav link styling (zero active dots, underlines, or color changes).
 * - ONLY Blogs (/blogs) and Book Now (/booking) navigate to separate pages.
 */
export function WebsiteHeader({ site, navigation }: WebsiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isHomeRoute = pathname === "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const topBarRef = useRef<HTMLDivElement>(null);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const scrollRafRef = useRef<number | null>(null);

  const cancelScrollAnim = useCallback(() => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  }, []);

  const smoothScrollToSection = useCallback(
    (targetId: string) => {
      cancelScrollAnim();

      const headerOffset = (topBarRef.current?.offsetHeight ?? 72) + 8;
      let targetY = 0;

      if (targetId !== "home") {
        const target = document.getElementById(targetId);
        if (!target) return;
        const rect = target.getBoundingClientRect();
        targetY = Math.max(0, window.scrollY + rect.top - headerOffset);
      }

      const prefersReducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;

      if (prefersReducedMotion) {
        window.scrollTo({ top: targetY, behavior: "instant" });
        return;
      }

      const startY = window.scrollY;
      const distance = targetY - startY;
      if (Math.abs(distance) < 4) return;

      // Fast, natural distance-aware duration (350ms–520ms)
      const duration = Math.min(520, Math.max(350, Math.abs(distance) * 0.14));
      let startTime: number | null = null;

      const step = (timestamp: number) => {
        if (startTime === null) startTime = timestamp;
        const elapsed = timestamp - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = easeInOutCubic(progress);

        window.scrollTo({ top: startY + distance * eased, behavior: "instant" });

        if (progress < 1) {
          scrollRafRef.current = window.requestAnimationFrame(step);
        } else {
          scrollRafRef.current = null;
        }
      };

      scrollRafRef.current = window.requestAnimationFrame(step);
    },
    [cancelScrollAnim],
  );

  // Stop scroll animation immediately if the user manually scrolls or touches
  useEffect(() => {
    window.addEventListener("wheel", cancelScrollAnim, { passive: true });
    window.addEventListener("touchstart", cancelScrollAnim, { passive: true });
    return () => {
      cancelScrollAnim();
      window.removeEventListener("wheel", cancelScrollAnim);
      window.removeEventListener("touchstart", cancelScrollAnim);
    };
  }, [cancelScrollAnim]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Smoothly scroll to hash target when arriving on `/` from `/blogs` or `/booking`
  useEffect(() => {
    if (!isHomeRoute) return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const timer = window.setTimeout(() => {
      smoothScrollToSection(hash);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isHomeRoute, smoothScrollToSection]);

  useEffect(() => {
    if (!mobileOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        toggleBtnRef.current?.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen]);

  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, item: NavItem) => {
    setMobileOpen(false);

    if (item.href.startsWith("/#")) {
      event.preventDefault();
      const targetId = item.href.slice(2);

      if (isHomeRoute) {
        smoothScrollToSection(targetId);
      } else {
        router.push(item.href);
      }
    }
  };

  return (
    <header
      className="sticky top-0 z-40 w-full transition-shadow duration-200"
      style={{
        backgroundColor: "var(--kavis-header-bg)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        borderBottom: "1px solid var(--kavis-header-border)",
        boxShadow: scrolled ? "0 4px 20px var(--kavis-header-shadow)" : "none",
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[var(--kavis-navy)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--kavis-surface)]"
      >
        Skip to main content
      </a>

      <div
        ref={topBarRef}
        className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto] items-center gap-3 px-4 sm:h-20 sm:gap-4 sm:px-8 lg:grid-cols-[auto_1fr_auto] lg:px-10"
      >
        {/* Left: Logo + KAVI'S Construction and Renovation */}
        <Link
          href="/#home"
          onClick={(e) =>
            handleNavClick(e, { id: "home", label: "Home", href: "/#home" })
          }
          className="inline-flex shrink-0 items-center gap-2 text-[var(--kavis-ink)] sm:gap-2.5"
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--kavis-navy)] shadow-sm sm:h-10 sm:w-10">
            <Image
              src={websiteImages.logo.mark.src}
              alt={websiteImages.logo.mark.alt}
              width={40}
              height={40}
              unoptimized
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <span className="kavis-font-serif text-[0.9375rem] font-semibold leading-tight tracking-[-0.015em] text-[var(--kavis-ink)] sm:text-[1.15rem] xl:text-[1.28rem]">
            {site.brandName}
          </span>
        </Link>

        {/* Center Navigation: uniform appearance, zero dots/underlines/color changes */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center gap-6 lg:flex xl:gap-8"
        >
          {navigation.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              onClick={(e) => handleNavClick(e, item)}
              className="whitespace-nowrap py-1 text-[0.9375rem] font-medium tracking-[0.015em] text-[var(--kavis-ink)]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Right: Prominent Book Now Button + Mobile Toggle */}
        <div className="flex shrink-0 items-center justify-end gap-3">
          <Link
            href={site.headerCtaHref}
            className="hidden whitespace-nowrap rounded-full border border-[var(--kavis-navy)] bg-[var(--kavis-navy)] px-6 py-2.5 text-[0.875rem] font-medium tracking-[0.02em] text-[var(--kavis-surface)] transition-colors hover:border-[var(--kavis-navy-hover)] hover:bg-[var(--kavis-navy-hover)] sm:inline-flex"
          >
            {site.headerCtaLabel}
          </Link>

          <button
            ref={toggleBtnRef}
            type="button"
            aria-expanded={mobileOpen}
            aria-controls="mobile-primary-nav"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--kavis-border-strong)] bg-[var(--kavis-header-mobile-bg)] text-[var(--kavis-ink)] sm:h-11 sm:w-11 lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Navigation Panel */}
      {mobileOpen && (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          style={{
            backgroundColor: "var(--kavis-header-mobile-bg)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            borderTop: "1px solid var(--kavis-header-border)",
          }}
          className="px-4 py-3.5 sm:px-8 sm:py-5 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-[var(--kavis-border)]">
            {navigation.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item)}
                  className="flex items-center py-2.5 text-[0.9375rem] font-medium text-[var(--kavis-ink)]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={site.headerCtaHref}
            onClick={() => setMobileOpen(false)}
            className="mt-4 flex min-h-[42px] w-full items-center justify-center rounded-full bg-[var(--kavis-navy)] px-6 py-2.5 text-[0.875rem] font-medium text-[var(--kavis-surface)] transition-colors hover:bg-[var(--kavis-navy-hover)]"
          >
            {site.headerCtaLabel}
          </Link>
        </nav>
      )}
    </header>
  );
}
