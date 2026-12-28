import type { StaticImageData } from "next/image";

/**
 * CMS-ready media reference.
 * Local static imports are used in mock mode; remote URL strings are supported
 * once the backend and Admin CMS contract is finalized.
 */
export interface MediaAsset {
  src: StaticImageData | string;
  alt: string;
  width?: number;
  height?: number;
  caption?: string;
  aspectRatio?: string;
  objectFit?: "cover" | "contain";
  /** Desktop CSS object-position focal point (e.g. "50% 96%"). */
  objectPosition?: string;
  /** Optional mobile CSS object-position focal point. */
  mobileObjectPosition?: string;
}

export interface NavItem {
  id: string;
  label: string;
  href: string;
}

export interface SiteSettings {
  brandName: string;
  brandTagline: string;
  headerCtaLabel: string;
  headerCtaHref: string;
  contactEmail: string;
  contactPhone: string;
  studioAddress: string;
  addressMapUrl: string;
  officeHours: string;
  socialLinks: Array<{
    platform: string;
    label: string;
    href: string;
  }>;
  copyrightText: string;
}

export interface HeroContent {
  categoryLabel: string;
  headline: string;
  subheadline: string;
  primaryCta: {
    label: string;
    href: string;
  };
  backgroundImage: MediaAsset;
}

export interface BeforeAfterComparison {
  id: string;
  projectTitle: string;
  category: ServiceCategory;
  description: string;
  beforeLabel: string;
  afterLabel: string;
  beforeImage: MediaAsset;
  afterImage: MediaAsset;
  note?: string;
}

export interface StudioValue {
  id: string;
  iconKey: "compass" | "shield" | "hammer" | "sparkles";
  title: string;
  description: string;
}

export interface AboutContent {
  pageEyebrow: string;
  pageHeading: string;
  pageDescription: string;
  sectionEyebrow: string;
  sectionHeading: string;
  paragraphs: string[];
  approachTitle: string;
  approachPoints: string[];
  workmanshipTitle: string;
  workmanshipText: string;
  customerFocusTitle: string;
  customerFocusText: string;
  calloutCard: {
    title: string;
    description: string;
  };
  primaryImage: MediaAsset;
  beforeAfter: BeforeAfterComparison;
  values: StudioValue[];
}

export type ServiceCategory =
  | "Home Renovation"
  | "Bathroom Renovation"
  | "Kitchen Renovation"
  | "Waterproofing"
  | "Full House Renovation";

export type ServiceInfoIcon =
  | "home"
  | "layers"
  | "shield"
  | "wrench"
  | "droplets"
  | "ruler"
  | "calendar";

export interface ServiceInfoItem {
  iconKey: ServiceInfoIcon;
  label: string;
}

export interface ServiceItem {
  id: string;
  slug: string;
  category: ServiceCategory;
  badgeLabel: string;
  title: string;
  shortDescription: string;
  fullDescription: string;
  image: MediaAsset;
  serviceInfo: ServiceInfoItem[];
  deliverables: string[];
  ctaLabel: string;
}

export type ProjectCategory = "All" | ServiceCategory;

export interface ProjectItem {
  id: string;
  slug: string;
  title: string;
  category: ServiceCategory;
  location: string;
  scopeSummary: string;
  description: string;
  highlights: string[];
  image: MediaAsset;
  area?: string;
  duration?: string;
}

export interface BlogPostPreview {
  id: string;
  slug: string;
  title: string;
  category: ServiceCategory;
  publishedDate: string;
  excerpt: string;
  bodyParagraphs: string[];
  image: MediaAsset;
  featured?: boolean;
  isDemoContent?: boolean;
}

export interface TestimonialItem {
  id: string;
  clientName: string;
  avatar?: MediaAsset;
  reviewDate?: string;
  serviceCategory?: ServiceCategory;
  rating?: number;
  quote: string;
}

export interface ProcessStep {
  id: string;
  stepNumber: string;
  title: string;
  description: string;
  deliverable: string;
}

export interface EnquiryFormConfig {
  eyebrow: string;
  heading: string;
  description: string;
  backgroundImage: MediaAsset;
  projectTypeOptions: string[];
  timelineOptions: string[];
  submitLabel: string;
  privacyNote: string;
  successHeading: string;
  successMessage: string;
  mockModeNotice: string;
}

export interface EnquirySubmissionPayload {
  fullName: string;
  email: string;
  phone: string;
  projectType: string;
  timeline: string;
  message: string;
}

export interface EnquirySubmissionResult {
  status: "submitted_mock" | "error";
  referenceCode?: string;
  message: string;
}

export interface BookingFormConfig {
  eyebrow: string;
  heading: string;
  description: string;
  serviceOptions: ServiceCategory[];
  submitLabel: string;
  privacyNote: string;
  successHeading: string;
  successMessage: string;
  mockModeNotice: string;
}

export interface BookingSubmissionPayload {
  fullName: string;
  mobileNumber: string;
  service: ServiceCategory;
}

export interface BookingSubmissionResult {
  status: "submitted_mock" | "error";
  referenceCode?: string;
  message: string;
}

export interface FooterContent {
  summary: string;
  exploreLinks: NavItem[];
  serviceLinks: Array<{ label: string; href: string }>;
  legalLinks: Array<{ label: string; href: string }>;
}

export interface PromoBannerItem {
  id: string;
  heading: string;
  description: string;
  ctaLabel: string;
  ctaHref: string;
  image: MediaAsset;
  isDemoContent?: boolean;
}

export interface ClientItem {
  id: string;
  name: string;
  /** Optional actual client logo image supplied via the CMS (rendered greyscale). */
  logo?: MediaAsset;
}

export interface WebsiteContent {
  site: SiteSettings;
  navigation: NavItem[];
  hero: HeroContent;
  about: AboutContent;
  clientsHeading: {
    heading: string;
    description: string;
  };
  clients: ClientItem[];
  servicesHeading: {
    eyebrow: string;
    heading: string;
    description: string;
  };
  services: ServiceItem[];
  projectsHeading: {
    eyebrow: string;
    heading: string;
    description: string;
    categories: ProjectCategory[];
  };
  projects: ProjectItem[];
  promoBanners: PromoBannerItem[];
  blogsHeading: {
    eyebrow: string;
    heading: string;
    description: string;
    demoNotice: string;
  };
  blogs: BlogPostPreview[];
  reviewsHeading: {
    eyebrow: string;
    heading: string;
    description: string;
  };
  testimonialsNote: string;
  testimonials: TestimonialItem[];
  booking: BookingFormConfig;
  footer: FooterContent;
}
