"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Menu, X } from "lucide-react";
import type { NavItem, SiteSettings } from "./types/cms";

interface WebsiteHeaderProps {
  site: SiteSettings;
  navigation: NavItem[];
}

/**
 * Transparent sticky header with single-page smooth scrolling:
 * - Home, About, Services, Projects, Reviews smoothly scroll within `/`
 *   without changing the route, adding dots, underlines, or active color effects.
 * - ONLY Blogs (/blogs) and Book Now (/booking) navigate to separate pages.
 * - Header background remains transparent at all scroll positions.
 */
export function WebsiteHeader({ site, navigation }: WebsiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isHomeRoute = pathname === "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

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
        if (targetId === "home") {
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          const target = document.getElementById(targetId);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }
      } else {
        router.push(item.href);
      }
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-transparent">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#1e1d1a] focus:px-4 focus:py-2 focus:text-sm focus:text-[#fbfaf6]"
      >
        Skip to main content
      </a>

      <div className="mx-auto grid h-20 max-w-7xl grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 lg:grid-cols-[auto_1fr_auto] lg:px-10">
        {/* Left: Logo + KAVI'S Construction and Renovation */}
        <Link
          href="/#home"
          onClick={(e) =>
            handleNavClick(e, { id: "home", label: "Home", href: "/#home" })
          }
          className="inline-flex shrink-0 items-center gap-2.5 text-[#1e1d1a]"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#cfc7ba] bg-[#fbfaf6]/90"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              className="text-[#5c614c]"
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
          <span className="kavis-font-serif text-[1.05rem] font-semibold leading-tight tracking-[-0.015em] text-[#1e1d1a] sm:text-[1.15rem] xl:text-[1.28rem]">
            {site.brandName}
          </span>
        </Link>

        {/* Center Navigation: uniform static appearance, no dots/underlines/color changes */}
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
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#cfc7ba] bg-[#fbfaf6]/90 text-[#1e1d1a] lg:hidden"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Navigation Panel (no active dots, underlines, or color changes) */}
      {mobileOpen && (
        <nav
          id="mobile-primary-nav"
          aria-label="Mobile navigation"
          className="border-t border-[#e5dfd4] bg-[#fbfaf6]/95 px-5 py-5 sm:px-8 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-[#ebe5da]">
            {navigation.map((item) => (
              <li key={item.id}>
                <Link
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item)}
                  className="flex items-center py-3.5 text-[1rem] font-medium text-[#1e1d1a]"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href={site.headerCtaHref}
            onClick={() => setMobileOpen(false)}
            className="mt-5 flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#1e1d1a] px-6 py-3 text-[0.9375rem] font-medium text-[#fbfaf6]"
          >
            {site.headerCtaLabel}
          </Link>
        </nav>
      )}
    </header>
  );
}
