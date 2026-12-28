# Website Content Models

This document outlines the centralized CMS-ready content structures used across `src/app/(website)/` and `src/components/website/`.

> **Integration boundary:** All pages currently read local mock data from `mockContent.ts` through `contentAdapter.ts`. No backend API endpoints, database schemas, authentication headers, or payment providers are assumed. When the backend and Admin CMS contracts are ready, implement `CmsDataAdapter` in a dedicated module and swap `activeAdapter`.

## Centralized Public Images (`websiteImages.ts`)
- All website image assets live under `public/images/website/` (`logo/`, `home/`, `about/`, `services/`, `projects/`, `banners/`, plus reserved `blogs/`, `reviews/`, `home/banners/` folders).
- `websiteImages.ts` manages every asset's public URL `src`, `alt`, `width`, `height`, `aspectRatio`, `objectFit`, and desktop/mobile `objectPosition` focal points in one place.

## Routes & Data Sections
| Route | Component | Content Keys |
| --- | --- | --- |
| `/` | `page.tsx` | `site`, `navigation`, `hero`, `about` (2nd section with `beforeAfter`), `clients`, `services`, `projects`, `promoBanners`, `reviewsHeading`, `testimonials` |
| `/services` | `services/page.tsx` | `servicesHeading`, `services` (exact 5 services) |
| `/projects` | `projects/page.tsx` | `projectsHeading`, `projects` (exact 5 categories) |
| `/blogs` | `blogs/page.tsx` | `blogsHeading`, `blogs` (demo articles marked `isDemoContent: true`) |
| `/booking` | `booking/page.tsx` | `booking`, `site` (submit via `submitBooking(payload)`) |

## Navigation & Contact (`SiteSettings`, `NavItem[]`)
- Center header nav: `Home` (`/#home`), `About` (`/#about`), `Services` (`/#services`), `Projects` (`/#projects`), `Reviews` (`/#reviews`) smooth-scroll on `/`; `Blogs` (`/blogs`) opens a separate page.
- Header CTA: `Book Now` (`/booking`). No duplicate Contacts link in header.
- Footer contact fields: `studioAddress`, `addressMapUrl`, `contactPhone` (`tel:` link), `contactEmail`, `officeHours`.

## Before & After (`BeforeAfterComparison` inside `AboutContent`)
- `projectTitle`, `category`, `description`, `beforeLabel`, `afterLabel`, `beforeImage`, `afterImage`, `note?`.
- Supply matched landscape photos (`16:10` recommended) of the same renovation project.

## Services (`servicesData.ts` — `ServiceItem[]`)
- Independent collection preserving the 5 original service images and paths untouched: `Home Renovation`, `Bathroom Renovation`, `Kitchen Renovation`, `Waterproofing`, `Full House Renovation`.
- Fields: `id`, `slug`, `category`, `badgeLabel`, `title`, `shortDescription`, `fullDescription`, `image`, `serviceInfo[]`, `deliverables[]`, `ctaLabel` (`"View Service"`).

## Projects (`projectsData.ts` — `ProjectItem[]`)
- Independent collection with 9 completely unique photographs (zero shared image paths with `servicesData.ts`).
- Categories: `"All"` plus the exact 5 service categories.
- Fields: `id`, `slug`, `title`, `category`, `location`, `scopeSummary`, `description`, `highlights[]`, `image` (`16:9` / `16:10` landscape recommended), optional `area?`, `duration?`.

## Blogs (`BlogPostPreview[]`)
- Fields: `id`, `slug`, `title`, `category`, `publishedDate`, `excerpt`, `bodyParagraphs[]`, `image`, `featured?`, `isDemoContent?`.
- Current mock posts are clearly labeled as demonstration content.

## Reviews (`TestimonialItem[]`)
- Kept exclusively on the homepage (`/#reviews`).
- Fields: `id`, `clientName`, `avatar?`, `reviewDate?`, `serviceCategory?`, `rating?` (`1–5`), `quote`.
- When empty (`[]`), renders `"Customer reviews will be available soon."`.

## Booking Form (`BookingFormConfig`, `BookingSubmissionPayload`)
- **Exactly 3 fields:** `fullName`, `mobileNumber` (Indian mobile format, optional `+91`), `service` (exact 5 options only).
- Currently routed through the isolated mock `submitBooking()` adapter with no network/database writes.

## Trusted by Our Clients (`clientsHeading`, `ClientItem[]`)
- Positioned horizontally between About and Services on the homepage.
- Fields: `id`, `name`, optional `logo?: MediaAsset` (renders greyscale image when supplied via CMS; falls back to clean neutral-grey typography when unavailable).
- Current clients: `Vision`, `Product`, `Sitemark`, `Nextmove`, `Network`.
This directory contains typed content models and static content for the Kavis Construction public website.

## What this is

- TypeScript interfaces that describe the shape of website content
- Static content objects used by the current frontend
- A transition layer before a real CMS or database-backed admin panel is added

## What this is not

- Not a database
- Not a CMS
- Not a content management API
- Not a replacement for a future Prisma/PostgreSQL data model

## Current purpose

These models exist so the website frontend has:

- a consistent content structure
- typed props for components
- a clear place to update content during development
- a smoother path to future CMS integration

## How the website currently uses this data

Pages and sections import content from the files in this folder and render it through presentational components.

Examples:

- home page sections read hero, service, process, project, blog, and FAQ content
- shared layout reads company contact and navigation content
- services and blog pages read structured content objects for cards and detail views

## How this should evolve later

When the admin panel and backend are introduced:

1. Keep the content shapes as the frontend contract where possible
2. Replace static exports with data fetched from the database or CMS layer
3. Move editable content into persistent storage
4. Add validation and admin editing workflows on top of these models

## Editing guidance

- Update content values here when the website copy or structure changes
- Update interfaces here when the frontend needs a new content field
- Keep this layer frontend-focused and presentation-safe
- Do not put secrets, database logic, or admin-only business rules in this folder

## Media / asset conventions

- `imagePublicId` fields are reserved for the external media provider's file identifier.
- ImageKit is the selected provider for this project; store the ImageKit `fileId` in `imagePublicId`.
- Keep `imagePublicId` for delete/replace operations; keep `imageUrl`/`src` as the delivery URL.
- Do not introduce Cloudinary-specific field names or provider-specific coupling in domain models.
