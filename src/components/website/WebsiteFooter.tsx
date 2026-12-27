import Link from "next/link";
import { Mail, MapPin, Phone } from "lucide-react";
import type { FooterContent, SiteSettings } from "./types/cms";

interface WebsiteFooterProps {
  site: SiteSettings;
  footer: FooterContent;
}

export function WebsiteFooter({ site, footer }: WebsiteFooterProps) {
  return (
    <footer className="bg-[#1c1b19] text-[#f1ede5]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-8 sm:py-16 lg:px-10 lg:py-20">
        <div className="grid grid-cols-1 gap-7 border-b border-[#33312d] pb-8 sm:grid-cols-2 sm:gap-10 sm:pb-12 lg:grid-cols-12 lg:gap-8">
          {/* Brand Column */}
          <div className="sm:col-span-2 lg:col-span-4">
            <Link href="/" className="inline-flex items-center gap-2.5 text-[#f1ede5]">
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-md border border-[#4a4640] bg-[#262421]"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  className="text-[#d7cbb8]"
                >
                  <path
                    d="M2.5 13.5V6.5L8 2.5L13.5 6.5V13.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d="M6 13.5V9.25H10V13.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
              <span className="kavis-font-serif text-xl font-medium tracking-tight">
                {site.brandName}
              </span>
            </Link>

            <p className="mt-4 max-w-sm text-[0.9375rem] leading-[1.68] text-[#c2bbb0]">
              {footer.summary}
            </p>
          </div>

          {/* Explore Links */}
          <div className="lg:col-span-2 lg:col-start-6">
            <h3 className="font-sans text-[0.75rem] font-medium tracking-[0.12em] text-[#d7cbb8] uppercase">
              Explore
            </h3>
            <ul className="mt-4 space-y-2.5">
              {footer.exploreLinks.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    className="text-[0.9375rem] text-[#c2bbb0] transition-colors hover:text-[#f1ede5]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Services Links */}
          <div className="lg:col-span-2">
            <h3 className="font-sans text-[0.75rem] font-medium tracking-[0.12em] text-[#d7cbb8] uppercase">
              Services
            </h3>
            <ul className="mt-4 space-y-2.5">
              {footer.serviceLinks.map((item) => (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="text-[0.9375rem] text-[#c2bbb0] transition-colors hover:text-[#f1ede5]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column */}
          <div className="lg:col-span-3">
            <h3 className="font-sans text-[0.75rem] font-medium tracking-[0.12em] text-[#d7cbb8] uppercase">
              Contact
            </h3>
            <ul className="mt-4 space-y-3 text-[0.9375rem] text-[#c2bbb0]">
              <li className="flex items-start gap-2.5">
                <MapPin
                  className="mt-1 h-4 w-4 shrink-0 text-[#d7cbb8]"
                  aria-hidden="true"
                />
                <a
                  href={site.addressMapUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="leading-[1.6] transition-colors hover:text-[#f1ede5] hover:underline"
                >
                  {site.studioAddress}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Phone
                  className="h-4 w-4 shrink-0 text-[#d7cbb8]"
                  aria-hidden="true"
                />
                <a
                  href={`tel:${site.contactPhone.replace(/[^+\d]/g, "")}`}
                  className="transition-colors hover:text-[#f1ede5] hover:underline"
                >
                  {site.contactPhone}
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <Mail
                  className="h-4 w-4 shrink-0 text-[#d7cbb8]"
                  aria-hidden="true"
                />
                <a
                  href={`mailto:${site.contactEmail}`}
                  className="transition-colors hover:text-[#f1ede5] hover:underline"
                >
                  {site.contactEmail}
                </a>
              </li>
            </ul>
            <p className="mt-4 text-[0.8125rem] text-[#a79f93]">{site.officeHours}</p>
          </div>
        </div>

        {/* Bottom Copyright Row */}
        <div className="flex flex-col gap-3 pt-7 text-[0.8125rem] text-[#a79f93] sm:flex-row sm:items-center sm:justify-between">
          <p>{site.copyrightText}</p>
          <div className="flex flex-wrap gap-5">
            {footer.legalLinks.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="transition-colors hover:text-[#f1ede5]"
              >
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
