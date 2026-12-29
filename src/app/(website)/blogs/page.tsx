import type { Metadata } from "next";
import { BlogsSection } from "@/components/website/BlogsSection";
import { getWebsiteContent } from "@/components/website/data/contentAdapter";
import { WebsiteFooter } from "@/components/website/WebsiteFooter";
import { WebsiteHeader } from "@/components/website/WebsiteHeader";

export const metadata: Metadata = {
  title: "Blogs | KAVI'S Construction and Renovation",
  description:
    "Explore useful ideas, expert tips and inspiration for creating better homes. Discover practical advice on renovation, interior improvements and home maintenance.",
};

export default async function BlogsPage() {
  const content = await getWebsiteContent();

  return (
    <div className="flex min-h-screen flex-col">
      <WebsiteHeader site={content.site} navigation={content.navigation} />

      <main id="main-content" className="flex-1 bg-[var(--kavis-bg)]">
        <BlogsSection
          heading={content.blogsHeading}
          posts={content.blogs}
        />
      </main>

      <WebsiteFooter site={content.site} footer={content.footer} />
    </div>
  );
}
