import Image from "next/image";
import { Star } from "lucide-react";
import { FadeIn } from "./FadeIn";
import type { TestimonialItem } from "./types/cms";

interface ReviewsSectionProps {
  heading: {
    eyebrow: string;
    heading: string;
    description: string;
  };
  note: string;
  testimonials: TestimonialItem[];
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/**
 * Green five-star rating row matching the attached testimonial-card reference.
 * Respects actual CMS rating (1–5); never forces five stars when rating is missing.
 */
function GreenRatingStars({ rating }: { rating: number }) {
  const safeRating = Math.max(0, Math.min(5, rating));
  const filledCount = Math.round(safeRating);

  return (
    <div
      className="flex items-center gap-2"
      aria-label={`Rated ${safeRating.toFixed(1)} out of 5 stars`}
    >
      <div className="flex items-center gap-1 text-[#12a673]" aria-hidden="true">
        {Array.from({ length: 5 }).map((_, index) => (
          <Star
            key={index}
            className="h-[18px] w-[18px]"
            fill={index < filledCount ? "currentColor" : "none"}
            strokeWidth={1.7}
          />
        ))}
      </div>
      <span className="text-[0.8125rem] font-semibold text-[#1e1d1a] tabular-nums">
        {safeRating.toFixed(1)}
        <span className="font-normal text-[#686157]"> / 5</span>
      </span>
    </div>
  );
}

/**
 * Clean white speech-bubble testimonial cards matching the second attached reference:
 * Review text, green star rating row (when supplied by CMS), subtle downward tail,
 * circular customer avatar (or neutral initials fallback), name, and review date.
 */
export function ReviewsSection({
  heading,
  note,
  testimonials,
}: ReviewsSectionProps) {
  const hasReviews = testimonials.length > 0;

  return (
    <section
      id="reviews"
      aria-labelledby="reviews-heading"
      className="border-t border-[#e8e2d7] bg-[#f5f1ea] px-4 py-10 sm:px-8 sm:py-20 lg:px-10 lg:py-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="flex flex-col gap-2 sm:gap-3 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <p className="kavis-eyebrow mb-2 sm:mb-3">{heading.eyebrow}</p>
              <h2
                id="reviews-heading"
                className="kavis-font-serif text-[1.5rem] font-medium leading-[1.2] text-[#1e1d1a] sm:text-[clamp(1.875rem,2.7vw,2.25rem)]"
              >
                {heading.heading}
              </h2>
            </div>
            <p className="max-w-md text-[0.84rem] leading-[1.6] text-[#585249] sm:text-[0.9375rem] sm:leading-[1.68]">
              {heading.description}
            </p>
          </div>
        </FadeIn>

        {!hasReviews ? (
          <FadeIn className="mt-6 sm:mt-10">
            <div className="rounded-[18px] border border-[#e3dcd0] bg-[#ffffff] px-5 py-8 text-center shadow-[0_6px_24px_rgba(30,29,26,0.04)] sm:rounded-[20px] sm:px-10 sm:py-14">
              <p className="kavis-font-serif text-[1.15rem] font-medium text-[#1e1d1a] sm:text-[1.375rem]">
                {note}
              </p>
            </div>
          </FadeIn>
        ) : (
          <div className="mt-10 grid grid-cols-1 gap-x-7 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((item, index) => (
              <FadeIn
                key={item.id}
                delayMs={(index % 3) * 55}
                className="flex h-full flex-col"
              >
                {/* White speech-bubble review card */}
                <article className="relative flex flex-1 flex-col rounded-[20px] border border-[#e7e1d7] bg-[#ffffff] p-6 shadow-[0_8px_24px_rgba(30,29,26,0.045)] sm:p-7">
                  <blockquote className="text-[0.9375rem] leading-[1.7] text-[#35322c]">
                    {item.quote}
                  </blockquote>

                  {typeof item.rating === "number" && (
                    <div className="mt-auto pt-6">
                      <GreenRatingStars rating={item.rating} />
                    </div>
                  )}

                  {/* Subtle speech-bubble tail pointing toward customer avatar */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-[10px] left-7 h-5 w-5 rotate-45 border-r border-b border-[#e7e1d7] bg-[#ffffff]"
                  />
                </article>

                {/* Author profile row outside bubble (exact reference composition) */}
                <div className="mt-6 flex items-center gap-3.5 pl-2">
                  {item.avatar ? (
                    <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full border border-[#dfd8cb] bg-[#eae3d7]">
                      <Image
                        src={item.avatar.src}
                        alt={item.avatar.alt}
                        fill
                        unoptimized
                        sizes="48px"
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#dfd8cb] bg-[#eae3d7] text-[0.875rem] font-semibold text-[#585249]"
                    >
                      {getInitials(item.clientName)}
                    </div>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-[0.9375rem] font-semibold text-[#1e1d1a]">
                      {item.clientName}
                    </p>
                    {item.reviewDate && (
                      <p className="mt-0.5 text-[0.8125rem] text-[#686157]">
                        {item.reviewDate}
                      </p>
                    )}
                  </div>
                </div>
              </FadeIn>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
