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
  const [activeSection, setActiveSection] = useState<string>("home");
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

  // Track active section on `/` for subtle gold underline
  useEffect(() => {
    if (!isHomeRoute) return;

    const sectionIds = navigation
      .filter((item) => item.href.startsWith("/#"))
      .map((item) => item.href.slice(2));

    const updateActiveSection = () => {
      const headerOffset = (topBarRef.current?.offsetHeight ?? 80) + 24;
      if (window.scrollY < 40) {
        setActiveSection("home");
        return;
      }

      let current = sectionIds[0] ?? "home";
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= headerOffset) {
          current = id;
        }
      }
      setActiveSection(current);
    };

    updateActiveSection();
    window.addEventListener("scroll", updateActiveSection, { passive: true });
    return () => window.removeEventListener("scroll", updateActiveSection);
  }, [isHomeRoute, navigation]);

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
      setActiveSection(targetId);

      if (isHomeRoute) {
        smoothScrollToSection(targetId);
      } else {
        router.push(item.href);
      }
    }
  };

  const isItemActive = (item: NavItem) => {
    if (item.href === pathname) return true;
    if (isHomeRoute && item.href.startsWith("/#")) {
      return activeSection === item.href.slice(2);
    }
    return false;
  };

  return (
    <header
      className="sticky top-0 z-40 w-full border-b border-[var(--kavis-border)] bg-[var(--kavis-surface)] transition-shadow duration-200"
      style={{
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
        className="kavis-container grid h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:h-[72px] sm:gap-4 lg:h-20 lg:grid-cols-[auto_1fr_auto]"
      >
        {/* Left: Transparent Logo Mark + KAVI'S Construction and Renovation */}
        <Link
          href="/#home"
          onClick={(e) =>
            handleNavClick(e, { id: "home", label: "Home", href: "/#home" })
          }
          className="inline-flex min-w-0 items-center gap-2 text-[var(--kavis-ink)] transition-opacity duration-150 hover:opacity-85 focus-visible:rounded-md focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--kavis-gold)] sm:gap-2.5 lg:shrink-0"
        >
          <Image
            src={websiteImages.logo.header.src}
            alt={websiteImages.logo.header.alt}
            width={websiteImages.logo.header.width}
            height={websiteImages.logo.header.height}
            unoptimized
            priority
            className="h-8 w-auto shrink-0 object-contain sm:h-9 lg:h-10"
          />
          <span className="kavis-font-serif whitespace-nowrap text-[clamp(0.6875rem,3.1vw,1.125rem)] font-semibold leading-none tracking-[-0.015em] text-[var(--kavis-ink)] lg:text-[1.15rem] xl:text-[1.25rem]">
            {site.brandName}
          </span>
        </Link>

        {/* Center Navigation: aligned links with subtle gold active-link underline */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center gap-6 lg:flex xl:gap-8"
        >
          {navigation.map((item) => {
            const active = isItemActive(item);
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={(e) => handleNavClick(e, item)}
                aria-current={item.href === pathname ? "page" : undefined}
                className={`kavis-btn-text relative whitespace-nowrap py-2 text-[var(--kavis-ink)] transition-colors duration-150 hover:text-[var(--kavis-navy)] ${
                  active ? "font-semibold" : "font-medium"
                }`}
              >
                {item.label}
                <span
                  aria-hidden="true"
                  className={`absolute inset-x-0 bottom-0.5 h-[2px] rounded-full bg-[var(--kavis-gold)] transition-opacity duration-200 ${
                    active ? "opacity-100" : "opacity-0"
                  }`}
                />
              </Link>
            );
          })}
        </nav>

        {/* Right: Desktop Book Now CTA + Mobile/Tablet Hamburger Toggle */}
        <div className="flex shrink-0 items-center justify-end gap-3">
          <Link
            href={site.headerCtaHref}
            className="kavis-btn kavis-btn-text hidden whitespace-nowrap items-center rounded-full border border-[var(--kavis-navy)] bg-[var(--kavis-navy)] px-6 py-2.5 text-[var(--kavis-surface)] transition-colors hover:border-[var(--kavis-navy-hover)] hover:bg-[var(--kavis-navy-hover)] lg:inline-flex"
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
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--kavis-border-strong)] bg-[var(--kavis-surface)] text-[var(--kavis-ink)] transition-colors hover:bg-[var(--kavis-bg-muted)] lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Navigation Panel (single Book Now CTA inside menu) */}
      {mobileOpen && (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          className="border-t border-[var(--kavis-border)] bg-[var(--kavis-surface)] px-[var(--kavis-px)] py-4 sm:py-5 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-[var(--kavis-border)]">
            {navigation.map((item) => {
              const active = isItemActive(item);
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item)}
                    aria-current={item.href === pathname ? "page" : undefined}
                    className={`flex min-h-[44px] items-center justify-between py-2.5 text-[0.9375rem] text-[var(--kavis-ink)] ${
                      active ? "font-semibold" : "font-medium"
                    }`}
                  >
                    <span>{item.label}</span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[var(--kavis-gold)]"
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <Link
            href={site.headerCtaHref}
            onClick={() => setMobileOpen(false)}
            className="kavis-btn kavis-btn-text mt-4 flex w-full items-center justify-center rounded-full bg-[var(--kavis-navy)] px-6 py-2.5 text-[var(--kavis-surface)] transition-colors hover:bg-[var(--kavis-navy-hover)]"
          >
            {site.headerCtaLabel}
          </Link>
        </nav>
      )}
    </header>
  );
}
