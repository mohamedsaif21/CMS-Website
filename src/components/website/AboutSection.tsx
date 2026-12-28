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
      className="bg-[#fbfaf6] px-4 py-12 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-8 sm:gap-10 lg:grid-cols-2 lg:items-center lg:gap-14">
          {/* Left: Clean Borderless Before & After Slider */}
          <FadeIn>
            <BeforeAfterSlider comparison={content.beforeAfter} />
          </FadeIn>

          {/* Right: About KAVI'S Construction and Renovation */}
          <FadeIn delayMs={70} className="max-w-[600px]">
            <p className="mb-3 font-sans text-[0.75rem] font-semibold uppercase tracking-[0.16em] text-[#6b655b] sm:text-[0.8125rem]">
              {content.sectionEyebrow}
            </p>
            <h2
              id="about-heading"
              className="kavis-font-serif text-[1.875rem] font-medium leading-[1.18] tracking-[-0.015em] text-[#1e1d1a] sm:text-[2.25rem] lg:text-[2.75rem]"
            >
              {content.sectionHeading}
            </h2>

            <div className="mt-5 space-y-4 font-sans text-[0.875rem] font-normal leading-[1.68] text-[#2f2d29] sm:mt-6 sm:space-y-[1.125rem] sm:text-[1rem]">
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
