import "dotenv/config";
import { input } from "@inquirer/prompts";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

interface SeedService {
  slug: string;
  title: string;
  category: string;
  badgeLabel: string;
  shortDescription: string;
  description: string;
  altText: string;
  serviceInfo: Array<{ iconKey: string; label: string }>;
  deliverables: string[];
  sortOrder: number;
}

const INITIAL_SERVICES: SeedService[] = [
  {
    slug: "home-renovation",
    title: "Home Renovation",
    category: "Home Renovation",
    badgeLabel: "Living & Layout",
    shortDescription:
      "Update living rooms, bedrooms, floors, and layouts for better comfort, light, and everyday use.",
    description:
      "Our Home Renovation service improves the rooms you use most. Whether opening up a living area, updating old flooring, or refreshing walls and ceilings, we plan every change carefully around your home.",
    altText:
      "Renovated living room with stone fireplace, comfortable sofa, and natural light",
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
    sortOrder: 0,
  },
  {
    slug: "bathroom-renovation",
    title: "Bathroom Renovation",
    category: "Bathroom Renovation",
    badgeLabel: "Wet-Area Care",
    shortDescription:
      "Build a clean, watertight bathroom with durable tiles, practical storage, and modern fixtures.",
    description:
      "Good bathroom renovation starts underneath the tiles. We prepare walls and floors properly, install waterproofing to stop leaks, and finish with neat tiling, vanities, and shower glass.",
    altText:
      "Renovated bathroom with stone walls, vessel sink, mirror, and black faucet",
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
    sortOrder: 1,
  },
  {
    slug: "kitchen-renovation",
    title: "Kitchen Renovation",
    category: "Kitchen Renovation",
    badgeLabel: "Culinary Space",
    shortDescription:
      "Create a bright, well-organized kitchen with sturdy cabinets, stone counters, and easy workflow.",
    description:
      "We turn dated kitchens into practical spaces made for daily cooking. From smart cabinet layouts and islands to durable countertops and clean finishes, every part is built for regular family life.",
    altText:
      "Bright renovated kitchen with wooden island, white cabinets, and pendant lights",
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
    sortOrder: 2,
  },
  {
    slug: "waterproofing",
    title: "Waterproofing",
    category: "Waterproofing",
    badgeLabel: "Leak Protection",
    shortDescription:
      "Protect roofs, balconies, terraces, bathrooms, and exterior walls from leaks and damp damage.",
    description:
      "Water damage weakens structures and ruins interior finishes over time. We inspect where water enters, repair surface cracks, apply durable waterproof coatings or sheets, and check drainage paths.",
    altText:
      "Protected concrete home base, sealed stone terrace edge, and neat exterior flashing",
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
    sortOrder: 3,
  },
  {
    slug: "full-house-renovation",
    title: "Full House Renovation",
    category: "Full House Renovation",
    badgeLabel: "Whole Home",
    shortDescription:
      "Complete home upgrades covering living spaces, kitchen, bathrooms, floors, and waterproofing together.",
    description:
      "When an entire home needs renewal, we manage every stage under one coordinated team. This keeps the look, quality, and schedule consistent across every room from start to finish.",
    altText:
      "Bright full house renovation with pale wooden floors and open garden view",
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
    sortOrder: 4,
  },
];

async function main() {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }

  const url = new URL(connectionString);
  if (
    url.hostname !== "localhost" &&
    url.hostname !== "127.0.0.1" &&
    !url.hostname.match(/::1|localhost/i)
  ) {
    const proceed = await input({
      message:
        "Database URL targets a remote host: " +
        url.hostname +
        ". Proceed with service seeding anyway? (y/N)",
      default: "N",
    });
    if (proceed.toLowerCase() !== "y") {
      console.error("Service seeding aborted: remote database target denied.");
      process.exitCode = 1;
      return;
    }
    console.warn("⚠️  Service seeding proceeding against remote database: " + url.hostname);
  }

  const client = new Client({ connectionString });
  await client.connect();

  try {
    await client.query("BEGIN");

    let inserted = 0;
    let skipped = 0;

    for (const service of INITIAL_SERVICES) {
      const result = await client.query(
        `INSERT INTO "services" (
          "id",
          "title",
          "slug",
          "category",
          "short_description",
          "description",
          "badge_label",
          "service_info",
          "deliverables",
          "image_url",
          "image_public_id",
          "alt_text",
          "sort_order",
          "updated_at",
          "is_active"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::text[], NULL, NULL, $10, $11, NOW(), true)
        ON CONFLICT ("slug") DO NOTHING
        RETURNING "id"`,
        [
          randomUUID(),
          service.title,
          service.slug,
          service.category,
          service.shortDescription,
          service.description,
          service.badgeLabel,
          JSON.stringify(service.serviceInfo),
          service.deliverables,
          service.altText,
          service.sortOrder,
        ],
      );

      if (result.rowCount === 1) {
        inserted += 1;
      } else {
        skipped += 1;
      }
    }

    await client.query("COMMIT");
    console.log(
      `Initial services seed complete: inserted=${inserted}, skipped=${skipped}`,
    );
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("Initial services seed failed:", error);
  process.exit(1);
});
