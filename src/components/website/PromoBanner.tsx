import Image from "next/image";
import Link from "next/link";
import { FadeIn } from "./FadeIn";
import type { MediaAsset } from "./types/cms";

interface PromoBannerProps {
  image: MediaAsset;
}

/**
 * Promotional architectural image banner placed between Projects gallery
 * and Customer Reviews on the homepage.
 */
export function PromoBanner({ image }: PromoBannerProps) {
  return (
    <section
      aria-labelledby="promo-heading"
      className="bg-[#fbfaf6] px-5 pb-16 sm:px-8 sm:pb-20 lg:px-10 lg:pb-24"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <div className="relative overflow-hidden rounded-[26px] bg-[#22201c] sm:rounded-[32px]">
            <Image
              src={image.src}
              alt={image.alt}
              fill
              sizes="(max-width: 1280px) 100vw, 1280px"
              className="object-cover object-center"
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#141310]/85 via-[#141310]/55 to-[#141310]/20"
            />

            <div className="relative z-10 flex min-h-[300px] flex-col items-start justify-center px-6 py-14 sm:min-h-[360px] sm:px-12 lg:px-16">
              <h2
                id="promo-heading"
                className="kavis-font-serif max-w-xl text-[clamp(1.875rem,3vw,2.6rem)] font-medium leading-[1.15] text-[#ffffff]"
              >
                Planning a Home Renovation?
              </h2>
              <p className="mt-3 max-w-lg text-[0.9375rem] leading-[1.68] text-[#efeae1] sm:text-[1rem]">
                Schedule a free consultation to discuss your kitchen, bathroom,
                waterproofing, or full house renovation goals.
              </p>
              <div className="mt-7">
                <Link
                  href="/booking"
                  className="inline-flex min-h-[46px] items-center justify-center rounded-full bg-[#ffffff] px-7 py-2.5 text-[0.875rem] font-medium text-[#1e1d1a] transition-colors duration-200 hover:bg-[#efeae1]"
                >
                  Book Now
                </Link>
              </div>
            </div>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
