import { FadeIn } from "./FadeIn";
import type { ProcessStep } from "./types/cms";

interface ProcessSectionProps {
  heading: {
    eyebrow: string;
    heading: string;
    description: string;
  };
  steps: ProcessStep[];
}

export function ProcessSection({ heading, steps }: ProcessSectionProps) {
  return (
    <section
      id="process"
      aria-labelledby="process-heading"
      className="border-t border-[var(--kavis-border)] bg-[var(--kavis-bg-muted)] px-5 py-16 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="mx-auto max-w-2xl text-center">
            <p className="kavis-eyebrow mb-3">{heading.eyebrow}</p>
            <h2
              id="process-heading"
              className="kavis-font-serif text-[clamp(1.875rem,2.7vw,2.25rem)] font-medium leading-[1.2] text-[var(--kavis-ink)]"
            >
              {heading.heading}
            </h2>
            <p className="mt-4 text-[0.9375rem] leading-[1.68] text-[var(--kavis-ink-secondary)] sm:text-[1rem]">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        <ol className="mt-12 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.id} className="h-full">
              <FadeIn delayMs={index * 55} className="h-full">
                <div className="flex h-full flex-col rounded-[22px] border border-[var(--kavis-border)] bg-[var(--kavis-surface)] p-6">
                  <div className="border-b border-[var(--kavis-border)] pb-4">
                    <span className="kavis-font-serif text-[1.75rem] font-medium text-[var(--kavis-navy)]">
                      {step.stepNumber}
                    </span>
                  </div>

                  <h3 className="kavis-font-serif mt-5 text-[1.25rem] font-medium leading-[1.28] text-[var(--kavis-ink)]">
                    {step.title}
                  </h3>
                  <p className="mt-2.5 text-[0.9375rem] leading-[1.62] text-[var(--kavis-ink-secondary)]">
                    {step.description}
                  </p>

                  <div className="mt-auto pt-5">
                    <p className="border-t border-[var(--kavis-border)] pt-3.5 text-[0.8125rem] text-[var(--kavis-ink-secondary)]">
                      <span className="font-medium text-[var(--kavis-ink)]">Output: </span>
                      {step.deliverable}
                    </p>
                  </div>
                </div>
              </FadeIn>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
