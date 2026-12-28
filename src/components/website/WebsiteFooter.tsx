"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, type MouseEvent } from "react";
import { ArrowRight, ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import { websiteImages } from "./data/websiteImages";
import type { FooterContent, SiteSettings } from "./types/cms";

interface WebsiteFooterProps {
  site: SiteSettings;
  footer: FooterContent;
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

export function WebsiteFooter({ site, footer }: WebsiteFooterProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isHomeRoute = pathname === "/";
  const scrollRafRef = useRef<number | null>(null);

  const cancelScrollAnim = useCallback(() => {
    if (scrollRafRef.current !== null) {
      window.cancelAnimationFrame(scrollRafRef.current);
      scrollRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    window.addEventListener("wheel", cancelScrollAnim, { passive: true });
    window.addEventListener("touchstart", cancelScrollAnim, { passive: true });
    return () => {
      cancelScrollAnim();
      window.removeEventListener("wheel", cancelScrollAnim);
      window.removeEventListener("touchstart", cancelScrollAnim);
    };
  }, [cancelScrollAnim]);

  const smoothScrollToSection = useCallback(
    (targetId: string) => {
      cancelScrollAnim();

      const header = document.querySelector("header");
      const headerOffset = (header ? Math.min(header.getBoundingClientRect().height, 84) : 72) + 8;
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

  const handleNavClick = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href.startsWith("/#")) return;
    event.preventDefault();
    const targetId = href.slice(2);
    if (isHomeRoute) {
      smoothScrollToSection(targetId);
    } else {
      router.push(href);
    }
  };

  const realSocialLinks = site.socialLinks.filter((s) =>
    /^https?:\/\//i.test(s.href),
  );

  return (
    <footer className="relative overflow-hidden bg-[var(--kavis-navy)] text-[var(--kavis-ink-on-dark)]">
      {/* Subtle architectural blueprint grid texture */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(to right, var(--kavis-gold-grid) 1px, transparent 1px), linear-gradient(to bottom, var(--kavis-gold-grid) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />

      {/* Top Consultation CTA Band */}
      <div className="relative border-b border-[var(--kavis-gold-border-subtle)]">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-8 sm:py-16 lg:px-10 lg:py-18">
          <div className="relative overflow-hidden rounded-[22px] border border-[var(--kavis-gold-border)] bg-[var(--kavis-navy-surface)] px-6 py-10 sm:rounded-[28px] sm:px-12 sm:py-14 lg:flex lg:items-center lg:justify-between lg:gap-10 lg:px-16">
            {/* Subtle architectural background photograph under deep navy overlay */}
            <Image
              src={websiteImages.home.hero.src}
              alt=""
              fill
              unoptimized
              sizes="(max-width: 1280px) 100vw, 1280px"
              className="pointer-events-none object-cover object-center opacity-20"
              aria-hidden="true"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--kavis-navy)]/95 via-[var(--kavis-navy)]/85 to-[var(--kavis-navy-surface)]/75"
            />

            <div className="relative z-10 max-w-2xl">
              <div className="mb-3 h-[2px] w-10 bg-[var(--kavis-gold)]" aria-hidden="true" />
              <h2 className="kavis-h2-section font-semibold text-[var(--kavis-surface)]">
                Ready to Transform Your Home?
              </h2>
              <p className="kavis-body mt-3 text-[var(--kavis-ink-on-dark-muted)]">
                Let&apos;s discuss your renovation plans and turn your ideas into a
                beautiful living space.
              </p>
            </div>

            <div className="relative z-10 mt-7 shrink-0 lg:mt-0">
              <Link
                href={site.headerCtaHref}
                className="kavis-btn-text inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--kavis-gold)] px-7 py-3 font-semibold text-[var(--kavis-navy)] shadow-sm transition-colors duration-200 hover:bg-[var(--kavis-gold-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-gold)]"
              >
                <span>Book a Consultation</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Main 4-Column Footer */}
      <div className="relative mx-auto max-w-7xl px-4 py-12 sm:px-8 sm:py-16 lg:px-10 lg:py-20">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 sm:gap-12 lg:grid-cols-[1.35fr_0.72fr_0.95fr_1.35fr] lg:gap-10">
          {/* Column 1 – Company */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link
              href="/#home"
              onClick={(e) => handleNavClick(e, "/#home")}
              className="inline-block"
            >
              <div className="inline-flex overflow-hidden rounded-xl border border-[var(--kavis-gold-border)] bg-[var(--kavis-navy)] p-2.5 shadow-sm">
                <Image
                  src={websiteImages.logo.full.src}
                  alt={websiteImages.logo.full.alt}
                  width={220}
                  height={155}
                  unoptimized
                  className="h-auto w-[188px] object-contain sm:w-[216px]"
                />
              </div>
            </Link>

            <h3 className="kavis-h3-card mt-5 text-[var(--kavis-surface)]">
              {site.brandName}
            </h3>

            <p className="kavis-desc mt-3 max-w-sm text-[var(--kavis-ink-on-dark-muted)]">
              {footer.summary}
            </p>

            {realSocialLinks.length > 0 && (
              <div className="mt-5 flex flex-wrap items-center gap-3">
                {realSocialLinks.map((social) => (
                  <a
                    key={social.platform}
                    href={social.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.label}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--kavis-gold-border)] text-[var(--kavis-gold)] transition-colors hover:bg-[var(--kavis-gold)] hover:text-[var(--kavis-navy)]"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Column 2 – Quick Links */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-surface)]">
              Quick Links
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-gold)]" aria-hidden="true" />
            <ul className="mt-5 space-y-2.5">
              {footer.exploreLinks.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex items-center py-0.5 text-[0.9375rem] text-[var(--kavis-ink-on-dark-muted)] transition-colors duration-150 hover:text-[var(--kavis-gold)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 – Our Services */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-surface)]">
              Our Services
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-gold)]" aria-hidden="true" />
            <ul className="mt-5 space-y-2.5">
              {footer.serviceLinks.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex items-center py-0.5 text-[0.9375rem] text-[var(--kavis-ink-on-dark-muted)] transition-colors duration-150 hover:text-[var(--kavis-gold)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4 – Contact Information */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-surface)]">
              Contact Information
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-gold)]" aria-hidden="true" />
            <ul className="mt-5 space-y-4 text-[0.9375rem] text-[var(--kavis-ink-on-dark-muted)]">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-gold-border)] bg-[var(--kavis-gold-tint)]">
                  <MapPin className="h-4 w-4 text-[var(--kavis-gold)]" aria-hidden="true" />
                </span>
                <a
                  href={site.addressMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="leading-[1.6] transition-colors duration-150 hover:text-[var(--kavis-gold)]"
                >
                  {site.studioAddress}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-gold-border)] bg-[var(--kavis-gold-tint)]">
                  <Phone className="h-4 w-4 text-[var(--kavis-gold)]" aria-hidden="true" />
                </span>
                <a
                  href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
                  className="py-1 transition-colors duration-150 hover:text-[var(--kavis-gold)]"
                >
                  {site.contactPhone}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-gold-border)] bg-[var(--kavis-gold-tint)]">
                  <Mail className="h-4 w-4 text-[var(--kavis-gold)]" aria-hidden="true" />
                </span>
                <a
                  href={`mailto:${site.contactEmail}`}
                  className="py-1 text-[0.875rem] transition-colors duration-150 hover:text-[var(--kavis-gold)] sm:text-[0.9375rem]"
                >
                  {site.contactEmail}
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Copyright Bar */}
      <div className="relative border-t border-[var(--kavis-gold-border-subtle)] bg-[var(--kavis-navy-deep)]">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-[0.8125rem] text-[var(--kavis-ink-on-dark-muted)] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-10">
          <p>{site.copyrightText}</p>
          {footer.legalLinks.length > 0 && (
            <div className="flex flex-wrap gap-5">
              {footer.legalLinks.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="transition-colors hover:text-[var(--kavis-gold)]"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
