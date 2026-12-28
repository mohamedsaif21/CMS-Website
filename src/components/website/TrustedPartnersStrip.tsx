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
      className="kavis-section border-t border-[var(--kavis-border)] bg-[var(--kavis-surface)]"
    >
      <div className="kavis-container">
        <FadeIn>
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="trusted-clients-heading"
              className="kavis-h2-section text-[var(--kavis-ink)]"
            >
              {heading}
            </h2>
            <p className="kavis-body mt-3 text-[var(--kavis-ink-secondary)]">
              {description}
            </p>
          </div>

          {clients.length > 0 && (
            <ul
              aria-label="Client companies"
              className="kavis-heading-gap flex flex-wrap items-center justify-center gap-x-8 gap-y-4 md:grid md:grid-cols-5 md:justify-items-center md:gap-[var(--kavis-grid-gap)]"
            >
              {clients.map((client) => (
                <li
                  key={client.id}
                  className="flex min-h-[44px] shrink-0 items-center justify-center md:w-full"
                >
                  {client.logo ? (
                    <Image
                      src={client.logo.src}
                      alt={client.logo.alt}
                      width={client.logo.width ?? 140}
                      height={client.logo.height ?? 36}
                      unoptimized
                      className="h-8 w-auto max-w-[140px] object-contain opacity-80 grayscale transition-opacity duration-200 hover:opacity-100 sm:h-9"
                    />
                  ) : (
                    <span className="whitespace-nowrap font-sans text-[1.0625rem] font-semibold tracking-[-0.015em] text-[var(--kavis-ink-secondary)] sm:text-[1.1875rem]">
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
