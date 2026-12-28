import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { FadeIn } from "./FadeIn";
import type { AboutContent } from "./types/cms";

interface AboutSectionProps {
  content: AboutContent;
}

export function AboutSection({ content }: AboutSectionProps) {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="kavis-section bg-[var(--kavis-bg)]"
    >
      <div className="kavis-container">
        <div className="kavis-grid-gap grid grid-cols-1 lg:grid-cols-2 lg:items-center">
          {/* Left: Clean Borderless Before & After Slider */}
          <FadeIn>
            <BeforeAfterSlider comparison={content.beforeAfter} />
          </FadeIn>

          {/* Right: About KAVI'S Construction and Renovation */}
          <FadeIn delayMs={70} className="max-w-[600px]">
            <p className="kavis-eyebrow mb-3">
              {content.sectionEyebrow}
            </p>
            <h2
              id="about-heading"
              className="kavis-h2-section text-[var(--kavis-ink)]"
            >
              {content.sectionHeading}
            </h2>

            <div className="kavis-body kavis-heading-gap space-y-4 text-[var(--kavis-ink)] sm:space-y-[1.125rem]">
              {content.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          </FadeIn>
        </div>
      </div>
    </section>
  );
}
