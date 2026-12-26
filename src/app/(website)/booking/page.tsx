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

      <main id="main-content" className="flex-1 bg-[#f5f1ea] px-5 py-14 sm:px-8 sm:py-16 lg:px-10 lg:py-20">
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 max-w-2xl">
            <p className="kavis-eyebrow mb-3">{content.booking.eyebrow}</p>
            <h1 className="kavis-font-serif text-[clamp(2.125rem,3.6vw,3rem)] font-medium leading-[1.14] text-[#1e1d1a]">
              {content.booking.heading}
            </h1>
            <p className="mt-4 text-[0.9375rem] leading-[1.68] text-[#585249] sm:text-[1.0625rem]">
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
