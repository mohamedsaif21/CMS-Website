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
    <footer className="relative overflow-hidden bg-[var(--kavis-footer-bg)] text-[var(--kavis-footer-ink)]">
      {/* Top Consultation CTA Band */}
      <div className="relative border-b border-[var(--kavis-footer-border)]">
        <div className="kavis-container kavis-section">
          <div className="kavis-card-radius relative border border-[var(--kavis-footer-border)] bg-[var(--kavis-footer-cta-bg)] px-6 py-10 sm:px-12 sm:py-14 lg:flex lg:items-center lg:justify-between lg:gap-10 lg:px-16">
            <div className="max-w-2xl">
              <div className="mb-3 h-[2px] w-10 bg-[var(--kavis-footer-accent)]" aria-hidden="true" />
              <h2 className="kavis-h2-section font-semibold text-[var(--kavis-footer-ink)]">
                Ready to Transform Your Home?
              </h2>
              <p className="kavis-body mt-3 text-[var(--kavis-footer-ink-secondary)]">
                Let&apos;s discuss your renovation plans and turn your ideas into a
                beautiful living space.
              </p>
            </div>

            <div className="mt-7 shrink-0 lg:mt-0">
              <Link
                href={site.headerCtaHref}
                className="kavis-btn-text inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full bg-[var(--kavis-footer-accent)] px-7 py-3 font-semibold text-[var(--kavis-footer-copyright-bg)] shadow-sm transition-colors duration-200 hover:bg-[var(--kavis-footer-accent-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-footer-accent)]"
              >
                <span>Book a Consultation</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Main 4-Column Footer */}
      <div className="kavis-container kavis-section relative">
        <div className="kavis-grid-gap grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.35fr_0.72fr_0.95fr_1.35fr]">
          {/* Column 1 – Company */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link
              href="/#home"
              onClick={(e) => handleNavClick(e, "/#home")}
              className="inline-block"
            >
              <div className="inline-flex overflow-hidden rounded-xl border border-[var(--kavis-footer-border)] bg-[var(--kavis-footer-copyright-bg)] p-2.5 shadow-sm">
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

            <h3 className="kavis-h3-card mt-5 text-[var(--kavis-footer-ink)]">
              {site.brandName}
            </h3>

            <p className="kavis-desc mt-3 max-w-sm text-[var(--kavis-footer-ink-secondary)]">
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
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--kavis-footer-accent-border)] text-[var(--kavis-footer-accent)] transition-colors hover:bg-[var(--kavis-footer-accent)] hover:text-[var(--kavis-footer-copyright-bg)]"
                  >
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Column 2 – Quick Links */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Quick Links
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-footer-accent)]" aria-hidden="true" />
            <ul className="mt-5 space-y-2.5">
              {footer.exploreLinks.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex items-center py-0.5 text-[0.9375rem] text-[var(--kavis-footer-ink-secondary)] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 3 – Our Services */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Our Services
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-footer-accent)]" aria-hidden="true" />
            <ul className="mt-5 space-y-2.5">
              {footer.serviceLinks.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    onClick={(e) => handleNavClick(e, item.href)}
                    className="inline-flex items-center py-0.5 text-[0.9375rem] text-[var(--kavis-footer-ink-secondary)] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Column 4 – Contact Information */}
          <div>
            <h3 className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[var(--kavis-footer-ink)]">
              Contact Information
            </h3>
            <div className="mt-2.5 h-[2px] w-8 bg-[var(--kavis-footer-accent)]" aria-hidden="true" />
            <ul className="mt-5 space-y-4 text-[0.9375rem] text-[var(--kavis-footer-ink-secondary)]">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <MapPin className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={site.addressMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="leading-[1.6] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)]"
                >
                  {site.studioAddress}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <Phone className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
                  className="py-1 transition-colors duration-150 hover:text-[var(--kavis-footer-accent)]"
                >
                  {site.contactPhone}
                </a>
              </li>

              <li className="flex items-center gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kavis-footer-accent-border)] bg-[var(--kavis-footer-accent-tint)]">
                  <Mail className="h-4 w-4 text-[var(--kavis-footer-accent)]" aria-hidden="true" />
                </span>
                <a
                  href={`mailto:${site.contactEmail}`}
                  className="py-1 text-[0.875rem] transition-colors duration-150 hover:text-[var(--kavis-footer-accent)] sm:text-[0.9375rem]"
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
        <div className="kavis-container flex flex-col gap-3 py-5 text-[0.8125rem] text-[var(--kavis-footer-ink-secondary)] sm:flex-row sm:items-center sm:justify-between">
          <p>{site.copyrightText}</p>
          {footer.legalLinks.length > 0 && (
            <div className="flex flex-wrap gap-5">
              {footer.legalLinks.map((item) => (
                <Link
                  key={item.label}
                  href={item.href}
                  className="transition-colors hover:text-[var(--kavis-footer-accent)]"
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
