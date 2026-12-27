import { Compass, Hammer, ShieldCheck, Sparkles } from "lucide-react";
import { BeforeAfterSlider } from "./BeforeAfterSlider";
import { FadeIn } from "./FadeIn";
import type { AboutContent, StudioValue } from "./types/cms";

interface AboutSectionProps {
  content: AboutContent;
}

function ValueIcon({ iconKey }: { iconKey: StudioValue["iconKey"] }) {
  const iconClass = "h-4 w-4 text-[#5c614c]";
  switch (iconKey) {
    case "compass":
      return <Compass className={iconClass} strokeWidth={1.7} aria-hidden="true" />;
    case "shield":
      return <ShieldCheck className={iconClass} strokeWidth={1.7} aria-hidden="true" />;
    case "hammer":
      return <Hammer className={iconClass} strokeWidth={1.7} aria-hidden="true" />;
    case "sparkles":
      return <Sparkles className={iconClass} strokeWidth={1.7} aria-hidden="true" />;
  }
}

export function AboutSection({ content }: AboutSectionProps) {
  return (
    <section
      id="about"
      aria-labelledby="about-heading"
      className="bg-[#fbfaf6] px-4 py-10 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-6 sm:gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left: Clean Borderless Before & After Slider */}
          <FadeIn className="lg:col-span-7">
            <BeforeAfterSlider comparison={content.beforeAfter} />
          </FadeIn>

          {/* Right: About Kavis Construction Content */}
          <FadeIn delayMs={70} className="lg:col-span-5">
            <p className="kavis-eyebrow mb-2 sm:mb-3">{content.sectionEyebrow}</p>
            <h2
              id="about-heading"
              className="kavis-font-serif text-[1.45rem] font-medium leading-[1.2] text-[#1e1d1a] sm:text-[clamp(1.875rem,2.7vw,2.25rem)]"
            >
              {content.sectionHeading}
            </h2>

            <div className="mt-3 space-y-2.5 text-[0.875rem] leading-[1.62] text-[#585249] sm:mt-4 sm:space-y-3 sm:text-[1rem] sm:leading-[1.7]">
              {content.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3.5 border-t border-[#e8e2d7] pt-5 sm:mt-8 sm:grid-cols-2 sm:gap-5 sm:pt-7">
              {content.values.map((value) => (
                <div key={value.id} className="flex items-start gap-2.5 sm:gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e3dcd0] bg-[#f5f1ea] sm:h-9 sm:w-9">
                    <ValueIcon iconKey={value.iconKey} />
                  </span>
                  <div>
                    <h3 className="font-sans text-[0.875rem] font-medium text-[#1e1d1a] sm:text-[0.9375rem]">
                      {value.title}
                    </h3>
                    <p className="mt-0.5 text-[0.78rem] leading-[1.5] text-[#585249] sm:mt-1 sm:text-[0.8125rem] sm:leading-[1.55]">
                      {value.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </FadeIn>
        </div>
      </div>
    </section>
  );
}
