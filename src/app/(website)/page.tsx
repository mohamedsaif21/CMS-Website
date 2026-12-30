import { AboutSection } from "@/components/website/AboutSection";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { FaqSection } from "@/components/website/FaqSection";
import { HeroSection } from "@/components/website/HeroSection";
import { ProcessSection } from "@/components/website/ProcessSection";
import { ProjectsGallery } from "@/components/website/ProjectsGallery";
import { PromoBanner } from "@/components/website/PromoBanner";
import { ReviewsSection } from "@/components/website/ReviewsSection";
import { ServicesSection } from "@/components/website/ServicesSection";
import { TrustedPartnersStrip } from "@/components/website/TrustedPartnersStrip";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";

export default async function HomePage() {
  const content = await getWebsiteContent();

  // Unique landscape photographs exclusively from `projectsData` (zero overlap with Services)
  const galleryImages = content.projects.map((project) => project.image);

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="flex-1">
        {/* 1. Curved 3-Panel Hero */}
        <HeroSection content={content.hero} />

        {/* 2. About – Before & After comparison */}
        <AboutSection content={content.about} />

        {/* 3. Trust Pillars – Why Choose KAVI'S? */}
        <TrustedPartnersStrip
          heading={content.clientsHeading.heading}
          description={content.clientsHeading.description}
          clients={content.clients}
        />

        {/* 4. Services */}
        <ServicesSection services={content.services} />

        {/* 5. Projects – Asymmetric 3-Column Bento Gallery */}
        <ProjectsGallery images={galleryImages} />

        {/* 6. Four-Step Work Process */}
        <ProcessSection />

        {/* 7. Promotional Architectural Banner Slider */}
        <div className="border-t border-[var(--kavis-border)] bg-[var(--kavis-bg)] pt-[var(--kavis-section-py)]">
          <PromoBanner banners={content.promoBanners} />
        </div>

        {/* 8. Customer Reviews */}
        <ReviewsSection
          heading={content.reviewsHeading}
          note={content.testimonialsNote}
          testimonials={content.testimonials}
        />

        {/* 9. Frequently Asked Questions */}
        <FaqSection />
      </main>

      {/* 10. Consultation CTA & Footer */}
      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
