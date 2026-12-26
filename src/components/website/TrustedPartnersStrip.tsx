import { FadeIn } from "./FadeIn";

interface TrustedPartnersStripProps {
  clients: string[];
}

/**
 * Horizontal "Our Valued Clients" section positioned between About and Services.
 * Displays only genuine client company names supplied through the CMS.
 * Never invents client names or describes clients as suppliers/partners.
 */
export function TrustedPartnersStrip({ clients }: TrustedPartnersStripProps) {
  return (
    <section
      aria-labelledby="valued-clients-heading"
      className="border-y border-[#e8e2d7] bg-[#ffffff] px-4 py-6 sm:px-8 sm:py-11 lg:px-10"
    >
      <div className="mx-auto max-w-7xl">
        <FadeIn>
          <h2
            id="valued-clients-heading"
            className="text-center font-sans text-[0.75rem] font-medium tracking-[0.14em] text-[#686157] uppercase sm:text-[0.8125rem]"
          >
            Our Valued Clients
          </h2>

          {clients.length > 0 ? (
            <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-center sm:mt-6 sm:gap-x-10 sm:gap-y-4">
              {clients.map((clientName) => (
                <li
                  key={clientName}
                  className="kavis-font-serif text-[1rem] font-medium tracking-[-0.01em] text-[#3d3932] sm:text-[1.25rem]"
                >
                  {clientName}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-center text-[0.8125rem] text-[#686157] sm:mt-3 sm:text-[0.875rem]">
              Client names will be displayed here once added through the CMS.
            </p>
          )}
        </FadeIn>
      </div>
    </section>
  );
}
