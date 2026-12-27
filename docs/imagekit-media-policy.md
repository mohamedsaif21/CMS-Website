# ImageKit Media Policy (Kavis Construction CMS)

## Scope
- Provider: ImageKit (`@imagekit/nodejs`).
- Asset root (locked): `/clients/kavis-construction`.
- Test-only location: `/clients/kavis-construction/_testing` (temporary assets; never production content).

## Approved future CMS upload policy (to enforce when upload endpoints/UI are implemented)
- Max file size: **500,000 bytes (500 KB)** hard limit.
- Allowed formats: **JPEG, PNG, WebP** only (`image/jpeg`, `image/png`, `image/webp`).
- Validation required on **both frontend and backend** (type, extension/MIME, and byte size). Backend validation is authoritative.
- Access control: **administrator-only uploads** (authenticated admin session required). No public/anonymous uploads.
- Storage mapping: persist ImageKit `fileId` in existing Prisma `imagePublicId` field; persist delivery URL in existing URL field. No schema changes.
- Foldering: uploads must resolve inside `/clients/kavis-construction` (reject path traversal / outside-root targets).
- Safety: never log secrets, never expose private key to browser/client bundles, never delete non-test assets from scripts.

## Operational notes
- Use `scripts/test-imagekit-connectivity.ts` for read-only auth/scope checks.
- Use `scripts/test-imagekit-lifecycle.ts` for temporary upload->verify->delete lifecycle verification (creates/deletes only its own `_testing` asset).
- Do not store secrets in repo; use `.env` locally and secure env vars in deployment.
