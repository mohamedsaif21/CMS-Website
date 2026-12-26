import { AboutSection } from "@/components/website/AboutSection";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { HeroSection } from "@/components/website/HeroSection";
import { ProjectsGallery } from "@/components/website/ProjectsGallery";
import { PromoBanner } from "@/components/website/PromoBanner";
import { ReviewsSection } from "@/components/website/ReviewsSection";
import { ServicesSection } from "@/components/website/ServicesSection";
import { TrustedPartnersStrip } from "@/components/website/TrustedPartnersStrip";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";
import projectCourtyard from "@/components/website/assets/project-courtyard.jpg";
import projectRidge from "@/components/website/assets/project-ridge.jpg";

export default async function HomePage() {
  const content = await getWebsiteContent();

  // Unique landscape renovation photographs only (zero duplicates, zero text overlays)
  const galleryImages = [
    ...content.projects.map((project) => project.image),
    {
      src: projectRidge,
      alt: "Stone and timber residential renovation surrounded by trees in warm afternoon light",
    },
  ];

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="flex-1">
        {/* 1. Home Hero */}
        <HeroSection content={content.hero} />

        {/* 2. About – Before & After comparison */}
        <AboutSection content={content.about} />

        {/* 3. Our Valued Clients */}
        <TrustedPartnersStrip clients={content.clients} />

        {/* 4. Services */}
        <ServicesSection services={content.services} />

        {/* 5. Projects – Image gallery only */}
        <ProjectsGallery images={galleryImages} />

        {/* 6. Promotional Architectural Image Banner */}
        <PromoBanner
          image={{
            src: projectCourtyard,
            alt: "Warm cedar courtyard renovation framing bright glass interiors",
          }}
        />

        {/* 7. Customer Reviews */}
        <ReviewsSection
          heading={content.reviewsHeading}
          note={content.testimonialsNote}
          testimonials={content.testimonials}
        />
      </main>

      {/* 8. Contact / Footer */}
      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
