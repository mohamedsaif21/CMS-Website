"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem, SiteSettings } from "./types/cms";

interface WebsiteHeaderProps {
  site: SiteSettings;
  navigation: NavItem[];
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * Sticky frosted-glass header with visibly fluid single-page smooth scrolling:
 * - Uses a lightweight rAF ease-in-out vertical scroll (550–900ms, cancelled on
 *   manual user scroll) so Home, About, Services, Projects, and Reviews glide
 *   smoothly beneath the sticky header without instant jumps or route changes.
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
        window.scrollTo({ top: targetY, behavior: "auto" });
        return;
      }

      const startY = window.scrollY;
      const distance = targetY - startY;
      if (Math.abs(distance) < 4) return;

      // Distance-aware natural duration (550ms–900ms) for a clearly visible fluid glide
      const duration = Math.min(900, Math.max(550, Math.abs(distance) * 0.42));
      let startTime: number | null = null;

      const step = (timestamp: number) => {
        if (startTime === null) startTime = timestamp;
        const elapsed = timestamp - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = easeInOutCubic(progress);

        window.scrollTo({ top: startY + distance * eased, behavior: "auto" });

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
        backgroundColor: "rgba(247, 244, 236, 0.78)",
        backdropFilter: "blur(16px)",
        WebkitBackdropFilter: "blur(16px)",
        borderBottom: "1px solid rgba(0, 0, 0, 0.08)",
        boxShadow: scrolled ? "0 4px 20px rgba(0, 0, 0, 0.04)" : "none",
      }}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#1e1d1a] focus:px-4 focus:py-2 focus:text-sm focus:text-[#fbfaf6]"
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
          className="inline-flex shrink-0 items-center gap-2 text-[#1e1d1a] sm:gap-2.5"
        >
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#cfc7ba] bg-[#fbfaf6]/85 sm:h-8 sm:w-8"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              className="text-[#5c614c] sm:h-4 sm:w-4"
            >
              <path
                d="M2.5 13.5V6.5L8 2.5L13.5 6.5V13.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M6 13.5V9.25H10V13.5"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="kavis-font-serif text-[0.9375rem] font-semibold leading-tight tracking-[-0.015em] text-[#1e1d1a] sm:text-[1.15rem] xl:text-[1.28rem]">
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
              className="whitespace-nowrap py-1 text-[0.9375rem] font-medium tracking-[0.015em] text-[#1e1d1a]"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Right: Prominent Book Now Button + Mobile Toggle */}
        <div className="flex shrink-0 items-center justify-end gap-3">
          <Link
            href={site.headerCtaHref}
            className="hidden whitespace-nowrap rounded-full border border-[#1e1d1a] bg-[#1e1d1a] px-6 py-2.5 text-[0.875rem] font-medium tracking-[0.02em] text-[#fbfaf6] transition-colors hover:border-[#5c614c] hover:bg-[#5c614c] sm:inline-flex"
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
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#cfc7ba] bg-[#fbfaf6]/85 text-[#1e1d1a] sm:h-11 sm:w-11 lg:hidden"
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
            backgroundColor: "rgba(247, 244, 236, 0.94)",
            backdropFilter: "blur(16px)",
            WebkitBackdropFilter: "blur(16px)",
            borderTop: "1px solid rgba(0, 0, 0, 0.08)",
          }}
          className="px-4 py-3.5 sm:px-8 sm:py-5 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-[#dfd9cd]">
            {navigation.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item)}
                  className="flex items-center py-2.5 text-[0.9375rem] font-medium text-[#1e1d1a]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={site.headerCtaHref}
            onClick={() => setMobileOpen(false)}
            className="mt-4 flex min-h-[42px] w-full items-center justify-center rounded-full bg-[#1e1d1a] px-6 py-2.5 text-[0.875rem] font-medium text-[#fbfaf6]"
          >
            {site.headerCtaLabel}
          </Link>
        </nav>
      )}
    </header>
  );
}
