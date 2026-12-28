import type { Metadata } from "next";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { ServicesSection } from "@/components/website/ServicesSection";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";

export const metadata: Metadata = {
  title: "Services | KAVI'S Construction and Renovation",
  description:
    "Home Renovation, Bathroom Renovation, Kitchen Renovation, Waterproofing, and Full House Renovation.",
};

export default async function ServicesPage() {
  const content = await getWebsiteContent();

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="flex-1 bg-[var(--kavis-bg-muted)]">
        <ServicesSection services={content.services} headingAs="h1" />
      </main>

      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
