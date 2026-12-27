# Website Content Models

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
