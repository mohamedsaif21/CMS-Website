-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('UPLOADING', 'PENDING', 'ATTACHED', 'DELETE_PENDING', 'DELETING', 'DELETED');

-- CreateEnum
CREATE TYPE "AssetDestination" AS ENUM ('branding', 'hero', 'about', 'partners', 'services', 'projects', 'banners', 'blogs');

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "file_key" VARCHAR(64) NOT NULL,
    "file_id" VARCHAR(255),
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "url" TEXT,
    "destination" "AssetDestination" NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "status" "AssetStatus" NOT NULL DEFAULT 'UPLOADING',
    "uploaded_by_id" UUID,
    "expires_at" TIMESTAMP(3),
    "delete_attempts" INTEGER NOT NULL DEFAULT 0,
    "last_delete_attempt_at" TIMESTAMP(3),
    "deletion_claim_id" UUID,
    "deletion_claimed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_file_key_key" ON "media_assets"("file_key");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_file_id_key" ON "media_assets"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_file_path_key" ON "media_assets"("file_path");

-- CreateIndex
CREATE INDEX "media_assets_status_expires_at_idx" ON "media_assets"("status", "expires_at");

-- CreateIndex
CREATE INDEX "media_assets_status_updated_at_idx" ON "media_assets"("status", "updated_at");

-- CreateIndex
CREATE INDEX "media_assets_uploaded_by_id_idx" ON "media_assets"("uploaded_by_id");

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
