import heroKitchen from "../assets/hero-kitchen.jpg";
import projectHarbor from "../assets/project-harbor.jpg";
import serviceKitchenBath from "../assets/service-kitchen-bath.jpg";
import serviceNewBuild from "../assets/service-new-build.jpg";
import serviceRenovation from "../assets/service-renovation.jpg";
import type { ServiceItem } from "../types/cms";

/**
 * Independent Services collection (`servicesData`).
 * Preserves all five existing service images, paths, and mappings unchanged.
 * Do NOT reuse Projects gallery images inside this collection.
 */
export const servicesData: ServiceItem[] = [
  {
    id: "svc-home-renovation",
    slug: "home-renovation",
    category: "Home Renovation",
    badgeLabel: "Living & Layout",
    title: "Home Renovation",
    shortDescription:
      "Update living rooms, bedrooms, floors, and layouts for better comfort, light, and everyday use.",
    fullDescription:
      "Our Home Renovation service improves the rooms you use most. Whether opening up a living area, updating old flooring, or refreshing walls and ceilings, we plan every change carefully around your home.",
    image: {
      src: serviceRenovation,
      alt: "Renovated living room with stone fireplace, comfortable sofa, and natural light",
    },
    serviceInfo: [
      { iconKey: "home", label: "Living Spaces" },
      { iconKey: "layers", label: "Floors & Walls" },
      { iconKey: "shield", label: "Clean Site Care" },
    ],
    deliverables: [
      "Layout updates and room changes",
      "Flooring and ceiling renewal",
      "Door, trim, and storage updates",
      "Final walkthrough and handover",
    ],
    ctaLabel: "View Service",
  },
  {
    id: "svc-bathroom-renovation",
    slug: "bathroom-renovation",
    category: "Bathroom Renovation",
    badgeLabel: "Wet-Area Care",
    title: "Bathroom Renovation",
    shortDescription:
      "Build a clean, watertight bathroom with durable tiles, practical storage, and modern fixtures.",
    fullDescription:
      "Good bathroom renovation starts underneath the tiles. We prepare walls and floors properly, install waterproofing to stop leaks, and finish with neat tiling, vanities, and shower glass.",
    image: {
      src: serviceKitchenBath,
      alt: "Renovated bathroom with stone walls, vessel sink, mirror, and black faucet",
    },
    serviceInfo: [
      { iconKey: "droplets", label: "Watertight Prep" },
      { iconKey: "layers", label: "Tiles & Vanity" },
      { iconKey: "shield", label: "Leak Protected" },
    ],
    deliverables: [
      "Old tile and fixture removal",
      "Full wet-area waterproofing",
      "Wall and floor tiling",
      "Vanity, mirror, and glass fitting",
    ],
    ctaLabel: "View Service",
  },
  {
    id: "svc-kitchen-renovation",
    slug: "kitchen-renovation",
    category: "Kitchen Renovation",
    badgeLabel: "Culinary Space",
    title: "Kitchen Renovation",
    shortDescription:
      "Create a bright, well-organized kitchen with sturdy cabinets, stone counters, and easy workflow.",
    fullDescription:
      "We turn dated kitchens into practical spaces made for daily cooking. From smart cabinet layouts and islands to durable countertops and clean finishes, every part is built for regular family life.",
    image: {
      src: heroKitchen,
      alt: "Bright renovated kitchen with wooden island, white cabinets, and pendant lights",
    },
    serviceInfo: [
      { iconKey: "layers", label: "Cabinets & Island" },
      { iconKey: "wrench", label: "Stone Counters" },
      { iconKey: "home", label: "Easy Layout" },
    ],
    deliverables: [
      "Practical kitchen layout planning",
      "Cabinet and island installation",
      "Stone or quartz countertop fitting",
      "Sink area and backsplash finishing",
    ],
    ctaLabel: "View Service",
  },
  {
    id: "svc-waterproofing",
    slug: "waterproofing",
    category: "Waterproofing",
    badgeLabel: "Leak Protection",
    title: "Waterproofing",
    shortDescription:
      "Protect roofs, balconies, terraces, bathrooms, and exterior walls from leaks and damp damage.",
    fullDescription:
      "Water damage weakens structures and ruins interior finishes over time. We inspect where water enters, repair surface cracks, apply durable waterproof coatings or sheets, and check drainage paths.",
    image: {
      src: serviceNewBuild,
      alt: "Protected concrete home base, sealed stone terrace edge, and neat exterior flashing",
    },
    serviceInfo: [
      { iconKey: "droplets", label: "Leak Sealing" },
      { iconKey: "shield", label: "Moisture Guard" },
      { iconKey: "wrench", label: "Crack Repair" },
    ],
    deliverables: [
      "Leak and damp inspection",
      "Crack repair and surface prep",
      "Protective waterproof coating",
      "Edge flashing and drainage checks",
    ],
    ctaLabel: "View Service",
  },
  {
    id: "svc-full-house-renovation",
    slug: "full-house-renovation",
    category: "Full House Renovation",
    badgeLabel: "Whole Home",
    title: "Full House Renovation",
    shortDescription:
      "Complete home upgrades covering living spaces, kitchen, bathrooms, floors, and waterproofing together.",
    fullDescription:
      "When an entire home needs renewal, we manage every stage under one coordinated team. This keeps the look, quality, and schedule consistent across every room from start to finish.",
    image: {
      src: projectHarbor,
      alt: "Bright full house renovation with pale wooden floors and open garden view",
    },
    serviceInfo: [
      { iconKey: "home", label: "Whole Home" },
      { iconKey: "layers", label: "Kitchen & Bath" },
      { iconKey: "shield", label: "Waterproofing" },
    ],
    deliverables: [
      "Full home plan and estimate",
      "Living, kitchen, and bath updates",
      "Waterproofing for wet and exterior areas",
      "Coordinated final handover",
    ],
    ctaLabel: "View Service",
  },
];
