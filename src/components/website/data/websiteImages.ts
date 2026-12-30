import type { MediaAsset } from "../types/cms";

/**
 * Centralized Image Configuration for KAVI'S Construction and Renovation.
 *
 * All images live inside `public/images/website/` and are referenced by public
 * URL paths so assets can be replaced directly in `public/` or tuned here
 * (width, height, aspectRatio, objectFit, desktop/mobile objectPosition)
 * without editing individual components.
 */
export const websiteImages = {
  logo: {
    full: {
      src: "/images/website/logo/company-logo.webp",
      alt: "KAVI'S Construction and Renovation official logo",
      width: 417,
      height: 293,
      aspectRatio: "417 / 293",
      objectFit: "contain",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    footer: {
      src: "/images/website/logo/company-logo-footer.webp",
      alt: "KAVI'S Construction and Renovation official logo",
      width: 385,
      height: 276,
      aspectRatio: "385 / 276",
      objectFit: "contain",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    header: {
      src: "/images/website/logo/company-logo-mark-header.webp",
      alt: "KAVI'S Construction and Renovation logo",
      width: 225,
      height: 186,
      aspectRatio: "225 / 186",
      objectFit: "contain",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    mark: {
      src: "/images/website/logo/company-logo-mark.webp",
      alt: "KAVI'S Construction and Renovation logo",
      width: 245,
      height: 245,
      aspectRatio: "1 / 1",
      objectFit: "contain",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
  },

  home: {
    hero: {
      src: "/images/website/home/hero.webp",
      alt: "Modern renovated home with warm timber soffits, natural stone walls, and glowing glass doors at dusk",
      width: 512,
      height: 288,
      aspectRatio: "16 / 9",
      objectFit: "cover",
      objectPosition: "50% 50%",
      mobileObjectPosition: "60% 50%",
    } satisfies MediaAsset,
    /**
     * Dedicated 3-panel curved hero gallery slots (target: 1920x1080 WebP, < 500KB each).
     * Replace the files directly in `public/images/website/home/` to upgrade
     * hero photography without editing components.
     * Current working fallbacks are seeded from existing verified site assets.
     */
    heroGallery: {
      left: {
        src: "/images/website/home/hero-left.webp",
        alt: "Warm renovated living and dining interior with walnut floors and natural light",
        width: 1344,
        height: 756,
        aspectRatio: "16 / 9",
        objectFit: "cover",
        objectPosition: "50% 55%",
        mobileObjectPosition: "50% 55%",
      } satisfies MediaAsset,
      center: {
        src: "/images/website/home/hero-center.webp",
        alt: "Modern renovated home with warm timber soffits, natural stone walls, and glowing glass doors at dusk",
        width: 512,
        height: 288,
        aspectRatio: "16 / 9",
        objectFit: "cover",
        objectPosition: "50% 50%",
        mobileObjectPosition: "60% 50%",
      } satisfies MediaAsset,
      right: {
        src: "/images/website/home/hero-right.webp",
        alt: "Contemporary renovated house exterior with stucco facade and teak soffits",
        width: 1344,
        height: 756,
        aspectRatio: "16 / 9",
        objectFit: "cover",
        objectPosition: "50% 50%",
        mobileObjectPosition: "50% 50%",
      } satisfies MediaAsset,
    },
  },

  about: {
    before: {
      src: "/images/website/about/before.jpg",
      alt: "Original house under construction showing scaffolding, concrete frame, and balcony structure",
      width: 833,
      height: 1280,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 98%",
      mobileObjectPosition: "50% 98%",
    } satisfies MediaAsset,
    after: {
      src: "/images/website/about/after.jpg",
      alt: "Completed house showing finished cream facade, brown balcony frame, glass railing, and canopy",
      width: 830,
      height: 1280,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 98%",
      mobileObjectPosition: "50% 98%",
    } satisfies MediaAsset,
  },

  // Services images — original 5 images preserved unchanged
  services: {
    homeRenovation: {
      src: "/images/website/services/home-renovation.webp",
      alt: "Renovated living room with stone fireplace, comfortable sofa, and natural light",
      width: 1152,
      height: 864,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    bathroomRenovation: {
      src: "/images/website/services/bathroom-renovation.webp",
      alt: "Renovated bathroom with stone walls, vessel sink, mirror, and black faucet",
      width: 1152,
      height: 864,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 55%",
    } satisfies MediaAsset,
    kitchenRenovation: {
      src: "/images/website/services/kitchen-renovation.webp",
      alt: "Bright renovated kitchen with wooden island, white cabinets, and pendant lights",
      width: 1152,
      height: 864,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    waterproofing: {
      src: "/images/website/services/waterproofing.webp",
      alt: "Protected concrete home base, sealed stone terrace edge, and neat exterior flashing",
      width: 1152,
      height: 864,
      aspectRatio: "4 / 3",
      objectFit: "cover",
      objectPosition: "50% 55%",
    } satisfies MediaAsset,
    fullHouseRenovation: {
      src: "/images/website/services/full-house-renovation.webp",
      alt: "Bright full house renovation with pale wooden floors and open garden view",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 9",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
  },

  // Projects gallery images — completely separate from Services
  projects: {
    project01: {
      src: "/images/website/projects/project-01.webp",
      alt: "Spacious renovated living and dining interior with walnut flooring and black-framed garden windows",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 55%",
    } satisfies MediaAsset,
    project02: {
      src: "/images/website/projects/project-02.webp",
      alt: "Modern renovated bathroom with double stone vanity, fluted oak drawers, and glass walk-in shower",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    project03: {
      src: "/images/website/projects/project-03.webp",
      alt: "Modern renovated kitchen with smoked-oak cabinetry, sage-taupe uppers, and curved quartzite island",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 55%",
    } satisfies MediaAsset,
    project04: {
      src: "/images/website/projects/project-04.webp",
      alt: "Residential terrace waterproofing with seamless matte gray membrane, flashing, and linear drain",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 60%",
    } satisfies MediaAsset,
    project05: {
      src: "/images/website/projects/project-05.webp",
      alt: "Renovated two-story limestone and cedar house viewed from the garden at late afternoon",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    project06: {
      src: "/images/website/projects/project-06.webp",
      alt: "Warm minimalist renovated living room with plaster fireplace, cream sofa, and pale oak built-ins",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 55%",
    } satisfies MediaAsset,
    project07: {
      src: "/images/website/projects/project-07.webp",
      alt: "Modern renovated interior hallway and floating oak staircase with vertical timber slat balustrade",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    project08: {
      src: "/images/website/projects/project-08.webp",
      alt: "Renovated contemporary house exterior with warm stucco facade, teak soffits, and glass balcony",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
    project09: {
      src: "/images/website/projects/project-09.webp",
      alt: "Renovated courtyard bedroom suite opening through wide bronze-framed glass doors to a stone terrace",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 10",
      objectFit: "cover",
      objectPosition: "50% 50%",
    } satisfies MediaAsset,
  },

  banners: {
    homeRenovationOffer: {
      src: "/images/website/banners/home-renovation-offer.webp",
      alt: "Modern courtyard home renovation with warm wood cladding and large glass windows",
      width: 864,
      height: 1152,
      aspectRatio: "16 / 9",
      objectFit: "cover",
      objectPosition: "50% 55%",
      mobileObjectPosition: "50% 50%",
    } satisfies MediaAsset,
    newYearOffer: {
      src: "/images/website/banners/new-year-offer.webp",
      alt: "Contemporary stone and timber renovated residence surrounded by greenery",
      width: 1344,
      height: 756,
      aspectRatio: "16 / 9",
      objectFit: "cover",
      objectPosition: "50% 50%",
      mobileObjectPosition: "55% 50%",
    } satisfies MediaAsset,
  },
} as const;
