import type { Metadata } from "next";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { ProjectsGallery } from "@/components/website/ProjectsGallery";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";

export const metadata: Metadata = {
  title: "Projects | KAVI'S Construction and Renovation",
  description: "Renovation photography gallery from KAVI'S Construction and Renovation.",
};

export default async function ProjectsPage() {
  const content = await getWebsiteContent();
  const galleryImages = content.projects.map((project) => project.image);

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="flex-1 bg-[var(--kavis-bg)]">
        <ProjectsGallery images={galleryImages} headingAs="h1" />
      </main>

      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
