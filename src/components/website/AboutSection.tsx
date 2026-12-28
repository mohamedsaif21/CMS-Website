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
      className="bg-[var(--kavis-bg)] px-4 py-12 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-center lg:gap-14">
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

            <div className="kavis-body mt-5 space-y-4 text-[var(--kavis-ink)] sm:mt-6 sm:space-y-[1.125rem]">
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
