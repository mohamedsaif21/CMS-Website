# KAVI'S Construction and Renovation — Frontend CMS Content Models

This document outlines the centralized CMS-ready content structures used across `src/app/(website)/` and `src/components/website/`.

> **Integration boundary:** All pages currently read local mock data from `mockContent.ts` through `contentAdapter.ts`. No backend API endpoints, database schemas, authentication headers, or payment providers are assumed. When the backend and Admin CMS contracts are ready, implement `CmsDataAdapter` in a dedicated module and swap `activeAdapter`.

## Routes & Data Sections
| Route | Component | Content Keys |
| --- | --- | --- |
| `/` | `page.tsx` | `site`, `navigation`, `hero`, `about` (2nd section with `beforeAfter`), `services`, `reviewsHeading`, `testimonials` |
| `/services` | `services/page.tsx` | `servicesHeading`, `services` (exact 5 services) |
| `/projects` | `projects/page.tsx` | `projectsHeading`, `projects` (exact 5 categories) |
| `/blogs` | `blogs/page.tsx` | `blogsHeading`, `blogs` (demo articles marked `isDemoContent: true`) |
| `/booking` | `booking/page.tsx` | `booking`, `site` (submit via `submitBooking(payload)`) |

## Navigation & Contact (`SiteSettings`, `NavItem[]`)
- Center header nav: `Home` (`/`), `About` (`/#about`), `Services` (`/services`), `Projects` (`/projects`), `Blogs` (`/blogs`), `Reviews` (`/#reviews` — scrolls smoothly to homepage Reviews section).
- Header CTA: `Book Now` (`/booking`). No duplicate Contacts link in header.
- Footer contact fields: `studioAddress`, `addressMapUrl`, `contactPhone` (`tel:` link), `contactEmail`, `officeHours`.

## Before & After (`BeforeAfterComparison` inside `AboutContent`)
- `projectTitle`, `category`, `description`, `beforeLabel`, `afterLabel`, `beforeImage`, `afterImage`, `note?`.
- Supply matched landscape photos (`16:10` recommended) of the same renovation project.

## Services (`servicesData.ts` — `ServiceItem[]`)
- Independent collection preserving the 5 original service images and paths untouched: `Home Renovation`, `Bathroom Renovation`, `Kitchen Renovation`, `Waterproofing`, `Full House Renovation`.
- Fields: `id`, `slug`, `category`, `badgeLabel`, `title`, `shortDescription`, `fullDescription`, `image`, `serviceInfo[]`, `deliverables[]`, `ctaLabel` (`"View Service"`).

## Projects (`projectsData.ts` — `ProjectItem[]`)
- Independent collection with 5 completely unique photographs (zero shared image paths with `servicesData.ts`).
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

## Our Valued Clients (`clients: string[]`)
- Positioned horizontally between About and Services on the homepage.
- Displays only genuine client company names supplied through the CMS.
