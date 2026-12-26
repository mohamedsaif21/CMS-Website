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
      className="bg-[#fbfaf6] px-5 py-16 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-12">
          {/* Left: Clean Borderless Before & After Slider */}
          <FadeIn className="lg:col-span-7">
            <BeforeAfterSlider comparison={content.beforeAfter} />
          </FadeIn>

          {/* Right: About Kavis Construction Content */}
          <FadeIn delayMs={70} className="lg:col-span-5">
            <p className="kavis-eyebrow mb-3">{content.sectionEyebrow}</p>
            <h2
              id="about-heading"
              className="kavis-font-serif text-[clamp(1.875rem,2.7vw,2.25rem)] font-medium leading-[1.2] text-[#1e1d1a]"
            >
              {content.sectionHeading}
            </h2>

            <div className="mt-4 space-y-3 text-[0.9375rem] leading-[1.7] text-[#585249] sm:text-[1rem]">
              {content.paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 border-t border-[#e8e2d7] pt-7 sm:grid-cols-2">
              {content.values.map((value) => (
                <div key={value.id} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e3dcd0] bg-[#f5f1ea]">
                    <ValueIcon iconKey={value.iconKey} />
                  </span>
                  <div>
                    <h3 className="font-sans text-[0.9375rem] font-medium text-[#1e1d1a]">
                      {value.title}
                    </h3>
                    <p className="mt-1 text-[0.8125rem] leading-[1.55] text-[#585249]">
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
