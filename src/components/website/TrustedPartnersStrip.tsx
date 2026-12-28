import Image from "next/image";
import { FadeIn } from "./FadeIn";
import type { ClientItem } from "./types/cms";

interface TrustedPartnersStripProps {
  heading: string;
  description: string;
  clients: ClientItem[];
}

/**
 * Horizontal "Trusted by Our Clients" showcase placed between About and Services.
 * Renders actual client logo images when provided by the CMS (greyscale, consistent height),
 * or clean typographic company names when logos are not supplied.
 * No borders, cards, invented logos, or supplier/partner wording.
 */
export function TrustedPartnersStrip({
  heading,
  description,
  clients,
}: TrustedPartnersStripProps) {
  return (
    <section
      aria-labelledby="trusted-clients-heading"
      className="bg-[#ffffff] px-4 py-10 sm:px-8 sm:py-14 lg:px-10 lg:py-16"
    >
      <div className="mx-auto max-w-6xl">
        <FadeIn>
          <div className="mx-auto max-w-xl text-center">
            <h2
              id="trusted-clients-heading"
              className="font-sans text-[0.8125rem] font-semibold uppercase tracking-[0.14em] text-[#585249] sm:text-[0.875rem]"
            >
              {heading}
            </h2>
            <p className="mt-2 font-sans text-[0.875rem] leading-[1.6] text-[#686157] sm:text-[0.9375rem]">
              {description}
            </p>
          </div>

          {clients.length > 0 && (
            <ul
              aria-label="Client companies"
              className="mt-7 flex flex-wrap items-center justify-center gap-x-7 gap-y-3.5 sm:mt-10 sm:gap-x-9 md:grid md:grid-cols-5 md:justify-items-center md:gap-x-8 md:gap-y-0"
            >
              {clients.map((client) => (
                <li
                  key={client.id}
                  className="flex h-9 shrink-0 items-center justify-center sm:h-10 md:w-full"
                >
                  {client.logo ? (
                    <Image
                      src={client.logo.src}
                      alt={client.logo.alt}
                      width={client.logo.width ?? 140}
                      height={client.logo.height ?? 36}
                      unoptimized
                      className="h-7 w-auto object-contain opacity-70 grayscale transition-opacity duration-200 hover:opacity-100 sm:h-8"
                    />
                  ) : (
                    <span className="whitespace-nowrap font-sans text-[1.0625rem] font-semibold tracking-[-0.02em] text-[#7c766d] sm:text-[1.25rem] lg:text-[1.4375rem]">
                      {client.name}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </FadeIn>
      </div>
    </section>
  );
}
