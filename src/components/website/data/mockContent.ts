import heroKitchen from "../assets/hero-kitchen.jpg";
import heroResidence from "../assets/hero-residence.jpg";
import projectCourtyard from "../assets/project-courtyard.jpg";
import projectHarbor from "../assets/project-harbor.jpg";
import projectRidge from "../assets/project-ridge.jpg";
import serviceKitchenBath from "../assets/service-kitchen-bath.jpg";
import serviceNewBuild from "../assets/service-new-build.jpg";
import serviceRenovation from "../assets/service-renovation.jpg";
import beforePlaceholder from "../assets/before-placeholder.jpg";
import afterPlaceholder from "../assets/after-placeholder.jpg";
import { projectsData } from "./projectsData";
import { servicesData } from "./servicesData";
import type { WebsiteContent } from "../types/cms";

/**
 * Centralized CMS-ready local mock data.
 * Organized clearly by domain: Site/Contact, Hero, About & Before/After,
 * Services (5 exact), Projects (5 exact), Blogs (demo articles), Reviews, Booking.
 * Do not invent genuine customer reviews, awards, or project statistics.
 */
export const mockWebsiteContent: WebsiteContent = {
  site: {
    brandName: "KAVI'S Construction and Renovation",
    brandTagline: "Home renovation, kitchens, bathrooms, and waterproofing.",
    headerCtaLabel: "Book Now",
    headerCtaHref: "/booking",
    contactEmail: "hello@example.com",
    contactPhone: "+91 97911 57516",
    studioAddress:
      "30/47, 4th Main Road, Near Jasmine Parcel Service, CIT Nagar East, CIT Nagar, Nandanam, Chennai, Tamil Nadu – 600035.",
    addressMapUrl:
      "https://www.google.com/maps/search/?api=1&query=30%2F47%2C+4th+Main+Road%2C+Near+Jasmine+Parcel+Service%2C+CIT+Nagar+East%2C+CIT+Nagar%2C+Nandanam%2C+Chennai%2C+Tamil+Nadu+600035",
    officeHours: "Monday – Saturday, by appointment",
    socialLinks: [
      { platform: "Instagram", label: "Instagram", href: "/booking" },
      { platform: "Facebook", label: "Facebook", href: "/booking" },
      { platform: "Pinterest", label: "Pinterest", href: "/#projects" },
    ],
    copyrightText: "© 2026 KAVI'S Construction and Renovation. All rights reserved.",
  },

  // Header navigation: Home, About, Services, Projects, Reviews scroll on `/`; ONLY Blogs & Book Now open separate pages
  navigation: [
    { id: "home", label: "Home", href: "/#home" },
    { id: "about", label: "About", href: "/#about" },
    { id: "services", label: "Services", href: "/#services" },
    { id: "projects", label: "Projects", href: "/#projects" },
    { id: "blogs", label: "Blogs", href: "/blogs" },
    { id: "reviews", label: "Reviews", href: "/#reviews" },
  ],

  hero: {
    categoryLabel: "Architecture / Home Renovation",
    headline: "Beautiful Spaces. Better Living.",
    subheadline:
      "From kitchen and bathroom upgrades to complete home renovations, we create comfortable spaces built around your lifestyle.",
    primaryCta: { label: "Explore Our Work", href: "/#projects" },
    backgroundImage: {
      src: heroResidence,
      alt: "Modern renovated home with warm timber soffits, natural stone walls, and glowing glass doors at dusk",
    },
  },

  about: {
    pageEyebrow: "About KAVI'S Construction and Renovation",
    pageHeading: "Careful renovation work built for everyday living.",
    pageDescription:
      "We focus on five core services with clear planning, reliable waterproofing, and neat finishes.",
    sectionEyebrow: "About Us",
    sectionHeading: "About KAVI'S Construction and Renovation",
    paragraphs: [
      "We help homeowners improve their spaces through quality renovation, careful planning and reliable workmanship.",
    ],
    approachTitle: "Our Renovation Approach",
    approachPoints: [
      "Listen to how you use each room before suggesting layout changes.",
      "Inspect moisture-prone surfaces early to prevent future leaks.",
      "Share a written plan and cost estimate before work starts.",
      "Keep you informed with calm, regular progress updates.",
    ],
    workmanshipTitle: "Quality Workmanship",
    workmanshipText:
      "Good renovation starts beneath the surface. We take care with preparation, waterproofing, leveling, and final fitting so finished rooms look neat and stay durable.",
    customerFocusTitle: "Customer-Focused Service",
    customerFocusText:
      "Your home is lived in every day. Our team keeps work areas tidy, answers questions clearly, and walks through every completed room with you before handover.",
    calloutCard: {
      title: "Quality work you can see and trust",
      description:
        "We prepare every surface properly before final finishes go on.",
    },
    primaryImage: {
      src: serviceRenovation,
      alt: "Warm renovated living room with natural light and stone fireplace",
    },
    beforeAfter: {
      id: "ba-kitchen-living",
      projectTitle: "Sample Kitchen & Living Transformation",
      category: "Full House Renovation",
      description:
        "Drag the divider horizontally to compare the raw framing stage with the finished open kitchen and living space. Replace with your own matched CMS photos anytime.",
      beforeLabel: "Before",
      afterLabel: "After",
      beforeImage: {
        src: beforePlaceholder,
        alt: "Original house under construction showing scaffolding, concrete frame, and balcony structure",
        objectPosition: "50% 100%",
      },
      afterImage: {
        src: afterPlaceholder,
        alt: "Completed house showing finished cream facade, brown balcony frame, glass railing, and canopy",
        objectPosition: "50% 96%",
      },
      note: "Preview comparison imagery — replace with matched site photos via the Admin CMS.",
    },
    values: [
      {
        id: "val-approach",
        iconKey: "compass",
        title: "Our Approach",
        description: "We listen first and plan each change around daily living.",
      },
      {
        id: "val-workmanship",
        iconKey: "hammer",
        title: "Quality Workmanship",
        description: "Proper surface prep, waterproofing, and neat finishes.",
      },
      {
        id: "val-planning",
        iconKey: "shield",
        title: "Clear Planning",
        description: "Simple scope notes and honest updates before and during work.",
      },
      {
        id: "val-satisfaction",
        iconKey: "sparkles",
        title: "Customer Satisfaction",
        description: "Tidy work areas and a careful walkthrough at handover.",
      },
    ],
  },

  // Genuine client company names only — populated via the Admin CMS.
  clients: [],

  servicesHeading: {
    eyebrow: "What We Do",
    heading: "Services",
    description:
      "We offer five focused residential renovation and waterproofing services under one dependable team.",
  },

  // Independent collection preserving all 5 original Services images unchanged
  services: servicesData,

  projectsHeading: {
    eyebrow: "Our Gallery",
    heading: "Projects",
    description:
      "Architectural gallery organized across our five renovation categories. Real project details will load from the Admin CMS.",
    categories: [
      "All",
      "Home Renovation",
      "Bathroom Renovation",
      "Kitchen Renovation",
      "Waterproofing",
      "Full House Renovation",
    ],
  },

  // Independent collection using 5 completely unique photographs (zero overlap with Services)
  projects: projectsData,

  // CMS-ready promotional banners (Poster 2 is demonstration content — no invented discounts/prices)
  promoBanners: [
    {
      id: "promo-home-renovation",
      heading: "Planning a Home Renovation?",
      description:
        "Let's transform your home with thoughtful design and quality workmanship.",
      ctaLabel: "Explore Our Services",
      ctaHref: "/#services",
      image: {
        src: projectCourtyard,
        alt: "Modern courtyard home renovation with warm wood cladding and large glass windows",
      },
    },
    {
      id: "promo-new-year",
      heading: "Start the New Year with a Better Home!",
      description:
        "Give your home a fresh new look with our renovation services.",
      ctaLabel: "Book Your Consultation",
      ctaHref: "/booking",
      image: {
        src: projectRidge,
        alt: "Contemporary stone and timber renovated residence surrounded by greenery",
      },
      isDemoContent: true,
    },
  ],

  blogsHeading: {
    eyebrow: "",
    heading: "Blogs",
    description:
      "Explore useful ideas, expert tips and inspiration for creating better homes. Discover practical advice on renovation, interior improvements and home maintenance.",
    demoNotice:
      "Demonstration content for layout preview only. Final articles will be managed through the Admin CMS.",
  },

  // 5 demonstration articles — clearly tagged `isDemoContent: true`
  blogs: [
    {
      id: "blog-full-house",
      slug: "full-house-renovation-planning",
      title: "Planning a Full House Renovation Step by Step",
      category: "Full House Renovation",
      publishedDate: "Demo Article · Dec 2026",
      excerpt:
        "Setting room priorities, selecting materials early, and keeping a simple checklist helps whole-home work stay calm and organized.",
      bodyParagraphs: [
        "Demonstration content prepared for layout preview. A full house renovation runs more smoothly when you list essential repairs first, followed by layout updates and final finishes.",
        "Deciding major materials—such as flooring, bathroom tiles, and kitchen cabinetry—before site work begins helps prevent delays while crews are scheduled.",
        "Keeping a modest contingency buffer allows unexpected repairs behind older walls or under floors to be handled properly.",
      ],
      image: {
        src: projectHarbor,
        alt: "Bright renovated full house interior looking out to a green garden",
      },
      featured: true,
      isDemoContent: true,
    },
    {
      id: "blog-home-tips",
      slug: "home-renovation-tips",
      title: "Simple Home Renovation Tips Before You Start",
      category: "Home Renovation",
      publishedDate: "Demo Article · Dec 2026",
      excerpt:
        "Small planning habits—like measuring daily storage needs and checking natural light—make everyday rooms much more comfortable.",
      bodyParagraphs: [
        "Demonstration content prepared for layout preview. Start by noticing which rooms feel crowded, dark, or hard to keep tidy during your regular weekly routine.",
        "Good daylight and clear walkways often make a bigger impact than adding extra furniture or decorative trim.",
        "Review sample flooring and wall finishes inside the actual room during morning and evening light before placing final orders.",
      ],
      image: {
        src: serviceRenovation,
        alt: "Warm renovated living room with natural light and stone fireplace",
      },
      isDemoContent: true,
    },
    {
      id: "blog-bathroom-ideas",
      slug: "bathroom-renovation-ideas",
      title: "Practical Bathroom Renovation Ideas for Daily Comfort",
      category: "Bathroom Renovation",
      publishedDate: "Demo Article · Dec 2026",
      excerpt:
        "Balanced lighting, easy-clean tiles, proper floor slope, and thoughtful vanity storage turn small bathrooms into calm spaces.",
      bodyParagraphs: [
        "Demonstration content prepared for layout preview. Always prioritize waterproofing behind walls and beneath floors before choosing decorative tile patterns.",
        "Recessed shower shelves and floating vanities keep everyday bottles off the floor and make weekly cleaning easier.",
        "Choose matte or lightly textured floor tiles for comfortable grip in wet areas.",
      ],
      image: {
        src: serviceKitchenBath,
        alt: "Clean renovated stone bathroom with vessel sink and matte black faucet",
      },
      isDemoContent: true,
    },
    {
      id: "blog-kitchen",
      slug: "kitchen-renovation-essentials",
      title: "Key Details to Consider in a Kitchen Renovation",
      category: "Kitchen Renovation",
      publishedDate: "Demo Article · Dec 2026",
      excerpt:
        "Clear counter space between sink, stove, and storage helps any kitchen feel easy and pleasant for daily cooking.",
      bodyParagraphs: [
        "Demonstration content prepared for layout preview. Focus first on comfortable spacing between cooking, washing, and food prep zones.",
        "Deep drawers for pots and pantry goods are often easier to reach than low shelves behind hinged doors.",
        "Pick durable countertop surfaces that wipe clean quickly and stand up well to everyday heat and spills.",
      ],
      image: {
        src: heroKitchen,
        alt: "Bright renovated kitchen with wooden island and white cabinets",
      },
      isDemoContent: true,
    },
    {
      id: "blog-waterproofing",
      slug: "waterproofing-basics",
      title: "Why Waterproofing Protects Every Renovation",
      category: "Waterproofing",
      publishedDate: "Demo Article · Dec 2026",
      excerpt:
        "Tiles and paint do not block moisture on their own. Proper waterproofing underneath stops leaks before damage spreads.",
      bodyParagraphs: [
        "Demonstration content prepared for layout preview. Slow water seepage through grout joints or fine terrace cracks can weaken plaster and framing over time.",
        "Effective waterproofing always begins with clean surface preparation, crack repair, and sealed corners around floor drains and walls.",
        "Checking exterior balconies, terraces, and wall bases before monsoon season keeps interior rooms dry year-round.",
      ],
      image: {
        src: serviceNewBuild,
        alt: "Sealed exterior concrete home base and stone terrace edge",
      },
      isDemoContent: true,
    },
  ],

  reviewsHeading: {
    eyebrow: "Client Reviews",
    heading: "Customer Reviews",
    description:
      "Genuine feedback and star ratings from homeowners, published directly through the CMS.",
  },

  testimonialsNote: "Customer reviews will be available soon.",

  // Intentionally empty in mock mode — never invent customer names, photos, reviews, or ratings.
  testimonials: [],

  booking: {
    eyebrow: "Schedule a Visit",
    heading: "Book Your Free Consultation",
    description:
      "Enter your name, mobile number, and preferred service to request a consultation with KAVI'S Construction and Renovation.",
    serviceOptions: [
      "Home Renovation",
      "Bathroom Renovation",
      "Kitchen Renovation",
      "Waterproofing",
      "Full House Renovation",
    ],
    submitLabel: "Submit Booking Request",
    privacyNote:
      "Your details are kept private and used only to arrange your consultation.",
    successHeading: "Booking Request Received",
    successMessage:
      "Thank you for contacting KAVI'S Construction and Renovation. Our team will reach out to you shortly.",
    mockModeNotice:
      "Preview mode: no data is sent to a backend server, database, or payment system yet.",
  },

  footer: {
    summary:
      "Focused on home renovation, bathroom renovation, kitchen renovation, waterproofing, and full house renovation.",
    exploreLinks: [
      { id: "f-home", label: "Home", href: "/#home" },
      { id: "f-about", label: "About", href: "/#about" },
      { id: "f-services", label: "Services", href: "/#services" },
      { id: "f-projects", label: "Projects", href: "/#projects" },
      { id: "f-blogs", label: "Blogs", href: "/blogs" },
      { id: "f-reviews", label: "Reviews", href: "/#reviews" },
      { id: "f-booking", label: "Book Now", href: "/booking" },
    ],
    serviceLinks: [
      { label: "Home Renovation", href: "/#services" },
      { label: "Bathroom Renovation", href: "/#services" },
      { label: "Kitchen Renovation", href: "/#services" },
      { label: "Waterproofing", href: "/#services" },
      { label: "Full House Renovation", href: "/#services" },
    ],
    legalLinks: [
      { label: "Privacy Policy", href: "/booking" },
      { label: "Terms of Use", href: "/booking" },
    ],
  },
};
