import type { ProjectItem } from "../types/cms";

const projGalleryBath = "/assets/proj-gallery-bath.jpg";
const projGalleryFullhouse = "/assets/proj-gallery-fullhouse.jpg";
const projGalleryHome = "/assets/proj-gallery-home.jpg";
const projGalleryKitchen = "/assets/proj-gallery-kitchen.jpg";
const projGalleryWaterproofing = "/assets/proj-gallery-waterproofing.jpg";

/**
 * Independent Projects gallery collection (`projectsData`).
 * Reads 9 unique photographs exclusively from `public/images/website/projects/`.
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
    image: websiteImages.projects.project01,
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
    image: websiteImages.projects.project02,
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
    image: websiteImages.projects.project03,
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
    image: websiteImages.projects.project04,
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
    image: websiteImages.projects.project05,
  },
  {
    id: "proj-calm-living",
    slug: "calm-living-room",
    title: "Calm Plaster Living Room",
    category: "Home Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Warm minimalist living room renovation with lime-plaster fireplace and built-in oak shelving.",
    description:
      "Sample Living Room Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Smooth lime-plaster fireplace feature",
      "Built-in pale oak cabinetry and shelving",
      "Herringbone wood flooring and soft daylight",
    ],
    image: websiteImages.projects.project06,
  },
  {
    id: "proj-travertine-hall",
    slug: "modern-travertine-staircase",
    title: "Travertine Staircase Hall",
    category: "Home Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Modern renovated double-height entryway with floating oak staircase and travertine flooring.",
    description:
      "Sample Modern House Interior showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Warm travertine stone flooring",
      "Floating oak stair treads and timber slats",
      "Recessed lighting and calm plaster walls",
    ],
    image: websiteImages.projects.project07,
  },
  {
    id: "proj-modern-exterior",
    slug: "contemporary-exterior-facade",
    title: "Teak & Stucco Exterior",
    category: "Full House Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Contemporary house exterior renovation with teak soffits, glass balcony railing, and stone paving.",
    description:
      "Sample House Exterior Renovation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Warm stucco facade with dark window frames",
      "Rich teak wood soffits and entrance door",
      "Clean glass balcony and landscaped driveway",
    ],
    image: websiteImages.projects.project08,
  },
  {
    id: "proj-courtyard-suite",
    slug: "courtyard-suite-transformation",
    title: "Courtyard Suite Retreat",
    category: "Full House Renovation",
    location: "Location via CMS",
    scopeSummary:
      "Residential transformation connecting a calm bedroom suite directly to a sunlit stone courtyard.",
    description:
      "Sample Residential Transformation showcase. Final location, photographs, and completed work notes will be managed through the Admin CMS.",
    highlights: [
      "Wide bronze-framed sliding glass doors",
      "Paved stone courtyard patio and garden",
      "Soft plaster finishes and oak joinery",
    ],
    image: websiteImages.projects.project09,
  },
];
