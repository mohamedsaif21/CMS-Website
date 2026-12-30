import {
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  type LucideIcon,
} from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { ProcessStep } from "./types/cms";

interface ProcessHeading {
  eyebrow: string;
  heading: string;
  description: string;
}

interface ProcessSectionProps {
  heading?: ProcessHeading;
  steps?: ProcessStep[];
}

const DEFAULT_HEADING: ProcessHeading = {
  eyebrow: "HOW WE WORK",
  heading: "Our Four-Step Process",
  description:
    "A straightforward workflow from initial visit to final walkthrough.",
};

const DEFAULT_STEPS: ProcessStep[] = [
  {
    id: "step-schedule-visit",
    stepNumber: "01",
    title: "Schedule Visit",
    description: "Book a convenient date online or by phone.",
    deliverable: "Confirmed appointment",
  },
  {
    id: "step-onsite-inspection",
    stepNumber: "02",
    title: "On-Site Inspection",
    description: "Room review and surface moisture checks.",
    deliverable: "Site assessment notes",
  },
  {
    id: "step-personalized-estimate",
    stepNumber: "03",
    title: "Personalized Estimate",
    description: "Written scope and quote tailored to your materials.",
    deliverable: "Written plan & estimate",
  },
  {
    id: "step-execution-handover",
    stepNumber: "04",
    title: "Execution & Handover",
    description: "Clean execution and room-by-room final walkthrough.",
    deliverable: "Walkthrough & handover",
  },
];

const STEP_ICONS: ReadonlyArray<LucideIcon> = [
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  CheckCircle2,
];

/**
 * Phase 6.3 — Architectural Four-Step Work Process timeline.
 * - Desktop (`lg+`): 4 horizontal steps connected by a subtle hairline rail.
 * - Tablet (`sm`–`lg`): balanced 2×2 architectural grid.
 * - Mobile (`< sm`): compact vertical timeline with left connecting line.
 * Preserves existing `ProcessSectionProps` (`heading`, `steps`) for full CMS
 * compatibility while supplying verified defaults when omitted.
 */
export function ProcessSection({
  heading = DEFAULT_HEADING,
  steps = DEFAULT_STEPS,
}: ProcessSectionProps) {
  return (
    <section
      id="process"
      aria-labelledby="process-heading"
      className="kavis-section border-t border-[var(--kavis-border)] bg-[var(--kavis-surface)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <div className="mx-auto max-w-2xl text-center">
            <p className="kavis-eyebrow mb-2 sm:mb-3">{heading.eyebrow}</p>
            <h2
              id="process-heading"
              className="kavis-h2-section text-[var(--kavis-ink)]"
            >
              {heading.heading}
            </h2>
            <p className="kavis-body mt-3 text-[var(--kavis-ink-secondary)]">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        <div className="kavis-heading-gap">
          <ol className="grid grid-cols-1 sm:grid-cols-2 sm:gap-x-8 sm:gap-y-10 lg:grid-cols-4 lg:gap-x-7 lg:gap-y-0">
            {steps.map((step, index) => {
              const Icon = STEP_ICONS[index] ?? CheckCircle2;
              const isLast = index === steps.length - 1;

              return (
                <li
                  key={step.id}
                  className={`relative sm:pb-0 ${isLast ? "pb-0" : "pb-7"}`}
                >
                  {/* Vertical connecting line on compact mobile timeline */}
                  {!isLast && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-11 bottom-0 left-[21px] w-px bg-[var(--kavis-border)] sm:hidden"
                    />
                  )}

                  <FadeIn delayMs={index * 60} className="h-full">
                    <div className="flex h-full items-start gap-4 sm:flex-col sm:gap-0">
                      {/* Icon node */}
                      <div className="relative z-10 flex shrink-0 items-center">
                        <span
                          aria-hidden="true"
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--kavis-gold-border)] bg-[var(--kavis-gold-tint)] text-[var(--kavis-gold)]"
                        >
                          <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                        </span>
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col pt-0.5 sm:w-full sm:pt-5">
                        <div className="flex items-baseline gap-2.5 sm:flex-col sm:gap-1.5">
                          <span className="kavis-font-serif text-[1.75rem] leading-none font-medium tracking-[-0.02em] text-[var(--kavis-gold)] tabular-nums sm:text-[2.25rem]">
                            {step.stepNumber}
                          </span>
                          <h3 className="kavis-h3-card text-[1.125rem] leading-[1.28] text-[var(--kavis-ink)] sm:text-[1.25rem]">
                            {step.title}
                          </h3>
                        </div>

                        <p className="kavis-desc mt-2 text-[var(--kavis-ink-secondary)]">
                          {step.description}
                        </p>

                        <p className="mt-2.5 text-[0.75rem] text-[var(--kavis-ink-secondary)] sm:mt-auto sm:pt-3">
                          <span className="font-medium text-[var(--kavis-ink)]">
                            Output:{" "}
                          </span>
                          {step.deliverable}
                        </p>
                      </div>
                    </div>
                  </FadeIn>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}
