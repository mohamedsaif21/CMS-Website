import type { Metadata } from "next";
import { BookingForm } from "@/components/website/BookingForm";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";

export const metadata: Metadata = {
  title: "Book Your Free Consultation | KAVI'S Construction and Renovation",
  description:
    "Tell us about your renovation requirements and schedule a consultation with our team.",
};

export default async function BookingPage() {
  const content = await getWebsiteContent();

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="kavis-section flex-1 bg-[var(--kavis-bg-muted)]">
        <div className="kavis-container">
          <div className="mb-[var(--kavis-heading-gap)] max-w-2xl">
            <p className="kavis-eyebrow mb-2 sm:mb-3">{content.booking.eyebrow}</p>
            <h1 className="kavis-h2-section text-[var(--kavis-ink)]">
              {content.booking.heading}
            </h1>
            <p className="kavis-body mt-3 text-[var(--kavis-ink-secondary)] sm:mt-4">
              {content.booking.description}
            </p>
          </div>

          <BookingForm config={content.booking} site={content.site} />
        </div>
      </main>

      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
