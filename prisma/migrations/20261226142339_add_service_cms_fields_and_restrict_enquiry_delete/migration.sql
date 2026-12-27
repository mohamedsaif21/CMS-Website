/*
  Warnings:

  - Added the required column `category` to the `services` table without a default value. This is not possible if the table is not empty.
  - Added the required column `short_description` to the `services` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "enquiries" DROP CONSTRAINT "enquiries_service_id_fkey";

-- AlterTable (additive columns; required fields staged nullable for verified backfill)
ALTER TABLE "services" ADD COLUMN     "badge_label" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "deliverables" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "service_info" JSONB,
ADD COLUMN     "short_description" TEXT;

-- Backfill only verified canonical slug/title mappings from mockContent.ts
UPDATE "services" SET "category" = CASE
  WHEN "slug" = 'home-renovation' OR "title" = 'Home Renovation' THEN 'Home Renovation'
  WHEN "slug" = 'bathroom-renovation' OR "title" = 'Bathroom Renovation' THEN 'Bathroom Renovation'
  WHEN "slug" = 'kitchen-renovation' OR "title" = 'Kitchen Renovation' THEN 'Kitchen Renovation'
  WHEN "slug" = 'waterproofing' OR "title" = 'Waterproofing' THEN 'Waterproofing'
  WHEN "slug" = 'full-house-renovation' OR "title" = 'Full House Renovation' THEN 'Full House Renovation'
END
WHERE "slug" IN ('home-renovation', 'bathroom-renovation', 'kitchen-renovation', 'waterproofing', 'full-house-renovation')
   OR "title" IN ('Home Renovation', 'Bathroom Renovation', 'Kitchen Renovation', 'Waterproofing', 'Full House Renovation');

-- Derive short_description from description only for verified canonical mappings
UPDATE "services" SET "short_description" = NULLIF(LEFT(
  SPLIT_PART(REGEXP_REPLACE("description", '\s+', ' ', 'g'), '.', 1), 240
), '')
WHERE "short_description" IS NULL AND "category" IS NOT NULL;

-- Report unresolved records instead of assigning arbitrary defaults
DO $$
DECLARE unresolved TEXT;
BEGIN
  SELECT STRING_AGG('id=' || "id"::text || ', slug=' || COALESCE("slug", '<null>') || ', title=' || COALESCE("title", '<null>'), '; ')
    INTO unresolved
    FROM "services"
    WHERE "category" IS NULL OR "short_description" IS NULL;

  IF unresolved IS NOT NULL THEN
    RAISE EXCEPTION 'Unresolved Service records require manual category/short_description backfill: %', unresolved
      USING ERRCODE = '23514';
  END IF;
END $$;

-- Enforce required nullability without assigning defaults
ALTER TABLE "services"
  ALTER COLUMN "category" SET NOT NULL,
  ALTER COLUMN "short_description" SET NOT NULL;

-- CreateIndex
CREATE INDEX "services_is_active_category_sort_order_idx" ON "services"("is_active", "category", "sort_order");

-- AddForeignKey
ALTER TABLE "enquiries" ADD CONSTRAINT "enquiries_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
