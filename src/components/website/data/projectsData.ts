import projGalleryBath from "../assets/proj-gallery-bath.jpg";
import projGalleryFullhouse from "../assets/proj-gallery-fullhouse.jpg";
import projGalleryHome from "../assets/proj-gallery-home.jpg";
import projGalleryKitchen from "../assets/proj-gallery-kitchen.jpg";
import projGalleryWaterproofing from "../assets/proj-gallery-waterproofing.jpg";
import type { ProjectItem } from "../types/cms";

/**
 * Independent Projects gallery collection (`projectsData`).
 * Uses five completely new, unique photographs exclusively for Projects.
 * ZERO image paths are shared with `servicesData.ts`.
 */
export const projectsData: ProjectItem[] = [
  {
    id: "proj-living-space",
    slug: "bright-living-space",
    title: "Bright Living Space",
    category: "Home Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Spacious renovated living and dining interior with walnut floors and soft daylight.",
    description:
      "Sample Home Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Open living and dining layout",
      "Warm walnut wood flooring",
      "Textured cream plaster walls",
    ],
    image: {
      src: projGalleryHome,
      alt: "Spacious renovated living and dining interior with walnut flooring and black-framed garden windows",
    },
  },
  {
    id: "proj-stone-bath",
    slug: "natural-stone-bathroom",
    title: "Natural Stone Bathroom",
    category: "Bathroom Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Modern bathroom with a double stone vanity, frameless rain shower, and limestone walls.",
    description:
      "Sample Bathroom Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Floating double stone vanity",
      "Frameless glass walk-in rain shower",
      "Honed limestone walls and recessed lighting",
    ],
    image: {
      src: projGalleryBath,
      alt: "Modern renovated bathroom with double stone vanity, fluted oak drawers, and glass walk-in shower",
    },
  },
  {
    id: "proj-oak-kitchen",
    slug: "warm-oak-kitchen",
    title: "Warm Oak Kitchen",
    category: "Kitchen Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Modern kitchen with smoked-oak cabinetry, matte upper units, and a curved stone island.",
    description:
      "Sample Kitchen Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Curved honed quartzite center island",
      "Smoked-oak lower cabinetry",
      "Concealed plaster range hood",
    ],
    image: {
      src: projGalleryKitchen,
      alt: "Modern renovated kitchen with smoked-oak cabinetry, sage-taupe uppers, and curved quartzite island",
    },
  },
  {
    id: "proj-dry-terrace",
    slug: "dry-and-protected-terrace",
    title: "Dry & Protected Terrace",
    category: "Waterproofing",
    location: "Location via CMS",
    scopeSummary:
      "Flat residential terrace sealed with matte elastomeric waterproof membrane and linear drain.",
    description:
      "Sample Waterproofing showcase. Final location, photographs, and inspection notes will be managed through the Admin CMS.",
    highlights: [
      "Seamless elastomeric waterproof membrane",
      "Brushed-aluminum perimeter flashing",
      "Stainless steel linear drainage channel",
    ],
    image: {
      src: projGalleryWaterproofing,
      alt: "Residential terrace waterproofing with seamless matte gray membrane, flashing, and linear drain",
    },
  },
  {
    id: "proj-garden-home",
    slug: "garden-view-home",
    title: "Garden View Home",
    category: "Full House Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Complete two-story residential renovation combining limestone cladding, cedar, and glass.",
    description:
      "Sample Full House Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Two-story limestone and cedar facade",
      "Wide sliding glass doors to garden patio",
      "Cohesive open-plan interior living",
    ],
    image: {
      src: projGalleryFullhouse,
      alt: "Renovated two-story limestone and cedar house viewed from the garden at late afternoon",
    },
  },
];
