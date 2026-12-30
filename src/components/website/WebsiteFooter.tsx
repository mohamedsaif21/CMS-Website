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
  const isBookingRoute =
    pathname === "/booking" || pathname?.startsWith("/booking/");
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
    <footer className="relative overflow-hidden bg-[var(--kavis-footer-bg)] text-[var(--kavis-footer-ink)]">
      {/* Top Consultation CTA Band — hidden on /booking */}
      {!isBookingRoute && (
        <div className="relative border-b border-[var(--kavis-footer-border)]">
          <div className="kavis-container py-4 sm:py-7 lg:py-8">
            <div className="kavis-card-radius relative flex flex-col gap-4 border border-[var(--kavis-footer-border)] bg-[var(--kavis-footer-cta-bg)] px-4 py-5 sm:gap-5 sm:px-8 sm:py-7 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:px-10 lg:py-7">
              <div className="max-w-2xl">
                <div className="mb-2 h-[2px] w-9 bg-[var(--kavis-footer-accent)] sm:mb-2.5" aria-hidden="true" />
                <h2 className="font-serif text-[clamp(1.375rem,1.15rem+0.85vw,1.875rem)] font-medium leading-[1.2] tracking-[-0.015em] text-[var(--kavis-footer-ink)]">
                  Ready to Transform Your Home?
                </h2>
                <p className="mt-1.5 text-[0.875rem] leading-[1.5] text-[var(--kavis-footer-ink-secondary)] sm:mt-2 sm:text-[0.9375rem] sm:leading-[1.55]">
                  Let&apos;s discuss your renovation plans and turn your ideas into a
                  beautiful living space.
                </p>
              </div>

              <div className="shrink-0">
                <Link
                  href={site.headerCtaHref}
                  className="kavis-btn-text inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[var(--kavis-footer-accent)] px-6 py-2.5 font-semibold text-[var(--kavis-footer-copyright-bg)] shadow-sm transition-colors duration-200 hover:bg-[var(--kavis-footer-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-footer-accent)] sm:min-h-[46px] sm:w-auto"
                >
                  <span>Book a Consultation</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main 4-Column Footer */}
      <div className="kavis-container relative py-6 sm:py-11 lg:py-12">
        <div className="grid grid-cols-1 gap-5 min-[360px]:grid-cols-2 min-[360px]:gap-x-4 min-[360px]:gap-y-5 sm:gap-x-8 sm:gap-y-9 md:grid-cols-3 lg:grid-cols-[1.3fr_0.75fr_0.95fr_1.35fr] lg:gap-8 xl:gap-10">
          {/* Column 1 – Company */}
          <div className="flex items-start gap-4 min-[360px]:col-span-2 sm:col-span-2 sm:gap-6 md:col-span-3 lg:col-span-1 lg:block">
            <Link
              href="/#home"
              onClick={(e) => handleNavClick(e, "/#home")}
              aria-label={`${site.brandName} – Back to home`}
              className="group relative inline-flex shrink-0 items-center justify-center rounded-lg px-2.5 py-2 transition-colors duration-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--kavis-footer-accent)] sm:px-3.5 sm:py-3"
            >
              {/* Subtle warm gold ambient glow behind transparent mark */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-3 rounded-full bg-[radial-gradient(ellipse_at_center,var(--kavis-footer-accent-tint),transparent_70%)] opacity-80 transition-opacity duration-300 group-hover:opacity-100"
              />
              {/* Architectural corner-bracket blueprint frame */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 h-3 w-3 border-t border-l border-[var(--kavis-footer-accent-border)] transition-all duration-300 group-hover:h-4 group-hover:w-4 group-hover:border-[var(--kavis-footer-accent)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 bottom-0 h-3 w-3 border-r border-b border-[var(--kavis-footer-accent-border)] transition-all duration-300 group-hover:h-4 group-hover:w-4 group-hover:border-[var(--kavis-footer-accent)]"
              />
              <Image
                src={websiteImages.logo.footer.src}
                alt={websiteImages.logo.footer.alt}
                width={websiteImages.logo.footer.width}
                height={websiteImages.logo.footer.height}
                unoptimized
                className="relative h-auto w-[88px] object-contain transition-transform duration-300 group-hover:scale-[1.03] min-[360px]:w-[100px] sm:w-[152px]"
              />
            </Link>

            <div className="min-w-0 lg:mt-5">
              <div
                className="mb-2.5 hidden h-[2px] w-7 bg-[var(--kavis-footer-accent)] lg:block"
                aria-hidden="true"
              />
              <h3 className="font-serif text-[1.0625rem] font-medium leading-[1.28] tracking-[-0.01em] text-[var(--kavis-footer-ink)] sm:text-[1.25rem] sm:leading-[1.3]">
                {site.brandName}
              </h3>

              <p className="mt-1.5 max-w-sm text-[0.8125rem] leading-[1.5] text-[var(--kavis-footer-ink-secondary)] sm:kavis-desc sm:mt-2 sm:text-[0.875rem] sm:leading-[1.58]">
                {footer.summary}
              </p>

              {realSocialLinks.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4 sm:gap-2.5">
                  {realSocialLinks.map((social) => (
                    <a
                      key={social.platform}
                      href={social.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--kavis-footer-accent-border)] text-[var(--kavis-footer-accent)] transition-colors hover:bg-[var(--kavis-footer-accent)] hover:text-[var(--kavis-footer-copyright-bg)]"
                    >
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Column 2 – Quick Links */}
          <div>
            <h3 className="font-sans text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Quick Links
            </h3>
            <div className="mt-1.5 h-[2px] w-7 bg-[var(--kavis-footer-accent)] sm:mt-2" aria-hidden="true" />
            <ul className="mt-2 space-y-0 sm:mt-3.5 sm:space-y-0.5">
              {footer.exploreLinks.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex min-h-[44px] items-center py-1 text-[0.875rem] text-[var(--kavis-footer-ink-secondary)] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)] sm:py-1.5 sm:text-[0.9375rem]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 – Our Services */}
          <div>
            <h3 className="font-sans text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Our Services
            </h3>
            <div className="mt-1.5 h-[2px] w-7 bg-[var(--kavis-footer-accent)] sm:mt-2" aria-hidden="true" />
            <ul className="mt-2 space-y-0 sm:mt-3.5 sm:space-y-0.5">
              {footer.serviceLinks.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex min-h-[44px] items-center py-1 text-[0.875rem] leading-[1.35] text-[var(--kavis-footer-ink-secondary)] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)] sm:py-1.5 sm:text-[0.9375rem]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4 – Contact Information */}
          <div className="min-[360px]:col-span-2 sm:col-span-2 md:col-span-1">
            <h3 className="font-sans text-[0.75rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Contact Information
            </h3>
            <div className="mt-1.5 h-[2px] w-7 bg-[var(--kavis-footer-accent)] sm:mt-2" aria-hidden="true" />
            <ul className="mt-2.5 space-y-1.5 text-[0.875rem] text-[var(--kavis-footer-ink-secondary)] sm:mt-4 sm:space-y-3 sm:text-[0.9375rem]">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <MapPin className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={site.addressMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] min-w-0 items-center py-0.5 leading-[1.5] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)] sm:py-1 sm:leading-[1.55]"
                >
                  {site.studioAddress}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <Phone className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
                  className="inline-flex min-h-[44px] min-w-0 items-center py-1 transition-colors duration-150 hover:text-[var(--kavis-footer-accent)]"
                >
                  {site.contactPhone}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <Mail className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={`mailto:${site.contactEmail}`}
                  className="inline-flex min-h-[44px] min-w-0 items-center [overflow-wrap:anywhere] py-1 text-[0.875rem] leading-[1.4] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)] md:text-[0.8125rem] lg:text-[0.9375rem]"
                >
                  {site.contactEmail}
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Copyright Bar */}
      <div className="relative border-t border-[var(--kavis-footer-border)] bg-[var(--kavis-footer-copyright-bg)]">
        <div className="kavis-container flex flex-col items-center gap-2 py-3.5 text-center text-[0.75rem] text-[var(--kavis-footer-ink-secondary)] sm:flex-row sm:items-center sm:justify-between sm:py-5 sm:text-left sm:text-[0.8125rem]">
          <p>{site.copyrightText}</p>
          {footer.legalLinks.length > 0 && (
            <div className="flex flex-wrap justify-center gap-5 sm:justify-end">
              {footer.legalLinks.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="inline-flex min-h-[44px] items-center transition-colors hover:text-[var(--kavis-footer-accent)]"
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
