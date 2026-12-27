-- CreateTable
CREATE TABLE "login_rate_limits" (
    "id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "window_start" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "blocked_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "login_rate_limits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "login_rate_limits_key_key" ON "login_rate_limits"("key");

-- CreateIndex
CREATE INDEX "login_rate_limits_updated_at_idx" ON "login_rate_limits"("updated_at");

-- Prevent invalid negative login attempt counts
ALTER TABLE "login_rate_limits"
ADD CONSTRAINT "login_rate_limits_failed_attempts_check"
CHECK ("failed_attempts" >= 0);