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
 * Header navigation:
 * Left: Logo + Kavis Construction
 * Center: Home, About, Services, Projects, Blogs, Reviews (no Contacts!)
 * Right: Prominent Book Now button -> /booking
 * Reviews smoothly scrolls to /#reviews (navigating home first if on another page).
 */
export function WebsiteHeader({ site, navigation }: WebsiteHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isHomeRoute = pathname === "/";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeId, setActiveId] = useState<string>("home");
  const toggleBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!isHomeRoute) {
      const matched = navigation.find(
        (item) => item.href !== "/" && !item.href.startsWith("/#") && pathname.startsWith(item.href),
      );
      const id = window.requestAnimationFrame(() =>
        setActiveId(matched?.id ?? ""),
      );
      return () => window.cancelAnimationFrame(id);
    }

    const updateHomeActive = () => {
      const ids = ["reviews", "projects", "services", "about"];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= window.innerHeight * 0.4 && rect.bottom >= 140) {
            setActiveId(id);
            return;
          }
        }
      }
      setActiveId("home");
    };

    updateHomeActive();
    window.addEventListener("scroll", updateHomeActive, { passive: true });
    window.addEventListener("resize", updateHomeActive, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateHomeActive);
      window.removeEventListener("resize", updateHomeActive);
    };
  }, [isHomeRoute, navigation, pathname]);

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

    if (item.href === "/" && isHomeRoute) {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
      setActiveId("home");
      return;
    }

    if (
      item.href === "/#about" ||
      item.href === "/#projects" ||
      item.href === "/#reviews"
    ) {
      event.preventDefault();
      const targetId = item.href.replace("/#", "");
      if (isHomeRoute) {
        const target = document.getElementById(targetId);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
          setActiveId(targetId);
        }
      } else {
        router.push(item.href);
      }
    }
  };

  return (
    <header
      className={`sticky top-0 z-40 w-full transition-colors duration-200 ${
        scrolled || mobileOpen
          ? "border-b border-[#e5dfd4] bg-[#f4f0e8]/95 backdrop-blur-sm"
          : "border-b border-transparent bg-[#f4f0e8]"
      }`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-[#1e1d1a] focus:px-4 focus:py-2 focus:text-sm focus:text-[#fbfaf6]"
      >
        Skip to main content
      </a>

      <div className="mx-auto grid h-20 max-w-7xl grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 lg:grid-cols-[auto_1fr_auto] lg:px-10">
        {/* Left: Logo + Kavis Construction */}
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="inline-flex shrink-0 items-center gap-2.5 text-[#1e1d1a]"
        >
          <span
            aria-hidden="true"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-[#cfc7ba] bg-[#fbfaf6]"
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
          <span className="kavis-font-serif text-[1.05rem] font-semibold leading-tight tracking-[-0.015em] sm:text-[1.15rem] xl:text-[1.28rem]">
            {site.brandName}
          </span>
        </Link>

        {/* Center Navigation: Home, About, Services, Projects, Blogs, Reviews */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center justify-center gap-6 lg:flex xl:gap-8"
        >
          {navigation.map((item) => {
            const isActive = activeId === item.id;
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={(e) => handleNavClick(e, item)}
                aria-current={isActive ? "page" : undefined}
                className={`relative whitespace-nowrap py-1 text-[0.9375rem] font-medium tracking-[0.015em] transition-colors ${
                  isActive
                    ? "text-[#8e6d51]"
                    : "text-[#38342d] hover:text-[#1e1d1a]"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -bottom-1.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#8e6d51]"
                  />
                )}
              </Link>
            );
          })}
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
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[#cfc7ba] bg-[#fbfaf6] text-[#1e1d1a] transition-colors hover:bg-[#ece6dc] lg:hidden"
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
          className="border-t border-[#e5dfd4] bg-[#fbfaf6] px-5 py-5 sm:px-8 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-[#ebe5da]">
            {navigation.map((item) => {
              const isActive = activeId === item.id;
              return (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item)}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex items-center justify-between py-3.5 text-[1rem] font-medium transition-colors ${
                      isActive ? "text-[#8e6d51]" : "text-[#1e1d1a]"
                    }`}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[#8e6d51]"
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
            className="mt-5 flex min-h-[46px] w-full items-center justify-center rounded-full bg-[#1e1d1a] px-6 py-3 text-[0.9375rem] font-medium text-[#fbfaf6] transition-colors hover:bg-[#5c614c]"
          >
            {site.headerCtaLabel}
          </Link>
        </nav>
      )}
    </header>
  );
}
