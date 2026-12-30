"use client";

import { Accordion } from "@base-ui/react/accordion";
import { Minus, Plus } from "lucide-react";
import { FadeIn } from "./FadeIn";

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

interface FaqSectionProps {
  items?: ReadonlyArray<FaqItem>;
}

/**
 * Verified FAQ answers grounded strictly in existing KAVI'S Construction and
 * Renovation information. Project-specific pricing, exact timelines, suburban
 * boundaries, material brands, and warranty periods are deliberately framed
 * honestly without inventing unconfirmed figures.
 */
const DEFAULT_FAQ_ITEMS: ReadonlyArray<FaqItem> = [
  {
    id: "faq-pricing",
    question: "How is renovation pricing calculated?",
    answer:
      "We do not publish flat-rate packages. After an on-site inspection, we prepare a personalized written estimate tailored to your room scope, layout needs, surface preparation, and material choices.",
  },
  {
    id: "faq-site-inspection",
    question: "Do you offer on-site inspections before starting work?",
    answer:
      "Yes. Every project begins with an on-site visit to understand how you use each room, inspect existing surfaces and moisture-prone areas, and discuss your renovation requirements before preparing a written plan.",
  },
  {
    id: "faq-timelines",
    question: "How long does a renovation project usually take?",
    answer:
      "Timelines depend on the size of the space, scope of work, material selection, and any crack repair or waterproofing needed beneath existing surfaces. An estimated schedule is confirmed after the on-site inspection.",
  },
  {
    id: "faq-chennai-coverage",
    question: "Which areas in Chennai do you serve?",
    answer:
      "Our office is located in CIT Nagar East, Nandanam, Chennai, and we take on residential renovation work across Chennai. Reach out or schedule a consultation to confirm service availability for your specific location.",
  },
  {
    id: "faq-materials-labour",
    question: "Do you handle both materials and labour?",
    answer:
      "Yes. We coordinate skilled execution across renovation stages and assist with practical material choices suited to everyday living. Exact supply responsibilities and specifications are confirmed in your written estimate before work begins.",
  },
  {
    id: "faq-warranty-support",
    question: "Do you provide warranty or post-handover support?",
    answer:
      "We walk through every completed room with you before handover and also offer periodic maintenance for ongoing upkeep. Any project-specific warranty terms and after-care coverage are confirmed in writing before site work starts.",
  },
];

/**
 * Phase 6.5 — Minimal single-column FAQ Accordion using `@base-ui/react/accordion`.
 * - First question expanded by default.
 * - Single expanded answer at a time (`multiple={false}`).
 * - Thin architectural hairline dividers, gold plus/minus indicators, zero cards or shadows.
 * - Respects `prefers-reduced-motion` via global rules in `website.css`.
 */
export function FaqSection({ items = DEFAULT_FAQ_ITEMS }: FaqSectionProps) {
  const defaultExpanded = items.length > 0 ? [items[0].id] : [];

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="kavis-section border-t border-[var(--kavis-border)] bg-[var(--kavis-bg-muted)]"
    >
      <div className="kavis-container">
        <div className="mx-auto max-w-[768px]">
          <FadeIn>
            <div className="text-center">
              <p className="kavis-eyebrow mb-2 sm:mb-3">Common Questions</p>
              <h2
                id="faq-heading"
                className="kavis-h2-section text-[var(--kavis-ink)]"
              >
                Frequently Asked Questions
              </h2>
              <p className="kavis-body mt-2.5 text-[var(--kavis-ink-secondary)]">
                Quick answers about inspections, estimates, and project workflow.
              </p>
            </div>
          </FadeIn>

          <FadeIn delayMs={60} className="kavis-heading-gap">
            <Accordion.Root
              defaultValue={defaultExpanded}
              multiple={false}
              className="border-t border-[var(--kavis-border)]"
            >
              {items.map((item) => (
                <Accordion.Item
                  key={item.id}
                  value={item.id}
                  className="border-b border-[var(--kavis-border)]"
                >
                  <Accordion.Header className="m-0">
                    <Accordion.Trigger className="group flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-5 py-5 text-left transition-colors duration-150 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--kavis-navy)]">
                      <span className="kavis-font-serif text-[1.0625rem] leading-[1.35] font-medium text-[var(--kavis-ink)] transition-colors duration-150 group-hover:text-[var(--kavis-navy)] sm:text-[1.1875rem]">
                        {item.question}
                      </span>
                      <span
                        aria-hidden="true"
                        className="flex h-7 w-7 shrink-0 items-center justify-center text-[var(--kavis-gold)]"
                      >
                        <Plus
                          className="h-5 w-5 transition-transform duration-200 group-data-[panel-open]:hidden"
                          strokeWidth={1.7}
                        />
                        <Minus
                          className="hidden h-5 w-5 transition-transform duration-200 group-data-[panel-open]:block"
                          strokeWidth={1.7}
                        />
                      </span>
                    </Accordion.Trigger>
                  </Accordion.Header>

                  <Accordion.Panel className="h-(--accordion-panel-height) overflow-hidden opacity-100 transition-[height,opacity] duration-250 ease-out data-starting-style:h-0 data-starting-style:opacity-0 data-ending-style:h-0 data-ending-style:opacity-0 motion-reduce:transition-none">
                    <div className="pr-10 pb-5">
                      <p className="kavis-body text-[var(--kavis-ink-secondary)]">
                        {item.answer}
                      </p>
                    </div>
                  </Accordion.Panel>
                </Accordion.Item>
              ))}
            </Accordion.Root>
          </FadeIn>
        </div>
      </div>
    </section>
  );
}
