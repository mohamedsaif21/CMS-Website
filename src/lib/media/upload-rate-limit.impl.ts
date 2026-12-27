import { createHmac, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  cleanupExpiredLoginAttempts,
  isUniqueConstraintError,
} from "@/lib/rate-limit";

const WINDOW_MS = 60_000;
const BLOCK_MS = 60_000;

export const ADMIN_IMAGE_UPLOAD_RATE_LIMIT = {
  maxAttempts: 10,
  windowMs: WINDOW_MS,
  blockMs: BLOCK_MS,
} as const;

type UploadRateLimitResult = {
  allowed: boolean;
  retryAfter: number;
  attempts: number;
};

function createUploadTrackingKey(adminUserId: string): string {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not configured");
  }
  const normalized = adminUserId.trim().toLowerCase();
  const hash = createHmac("sha256", secret)
    .update(`admin-image-upload:${normalized}`)
    .digest("hex");
  return `admin-image-upload:${hash}`;
}

export async function consumeAdminImageUploadAttempt(
  adminUserId: string,
): Promise<UploadRateLimitResult> {
  // Opportunistic cleanup keeps this isolated table from growing; failures must not block uploads.
  try {
    await cleanupExpiredLoginAttempts();
  } catch {
    // best-effort only
  }

  const key = createUploadTrackingKey(adminUserId);
  const limit = ADMIN_IMAGE_UPLOAD_RATE_LIMIT.maxAttempts;
  const now = new Date();
  const windowCutoff = new Date(now.getTime() - WINDOW_MS);
  const blockedUntil = new Date(now.getTime() + BLOCK_MS);

  const result = await prisma.$queryRaw<
    {
      failed_attempts: number;
      blocked_until: Date | null;
      window_start: Date;
    }[]
  >`
  INSERT INTO login_rate_limits (
    id,
    key,
    failed_attempts,
    window_start,
    created_at,
    updated_at
  )
  VALUES (
    ${randomUUID()}::uuid,
    ${key},
    1,
    ${now}::timestamp(3),
    ${now}::timestamp(3),
    ${now}::timestamp(3)
  )
  ON CONFLICT (key)
  DO UPDATE SET
    failed_attempts = CASE
      WHEN login_rate_limits.blocked_until <= ${now}::timestamp(3)
        OR login_rate_limits.window_start <= ${windowCutoff}::timestamp(3)
      THEN 1
      ELSE login_rate_limits.failed_attempts + 1
    END,
    window_start = CASE
      WHEN login_rate_limits.blocked_until <= ${now}::timestamp(3)
        OR login_rate_limits.window_start <= ${windowCutoff}::timestamp(3)
      THEN ${now}::timestamp(3)
      ELSE login_rate_limits.window_start
    END,
    blocked_until = CASE
      WHEN login_rate_limits.blocked_until <= ${now}::timestamp(3)
        OR login_rate_limits.window_start <= ${windowCutoff}::timestamp(3)
      THEN NULL::timestamp(3)
      WHEN (
        CASE
          WHEN login_rate_limits.blocked_until <= ${now}::timestamp(3)
            OR login_rate_limits.window_start <= ${windowCutoff}::timestamp(3)
          THEN 1
          ELSE login_rate_limits.failed_attempts + 1
        END
      ) > ${limit}
      THEN ${blockedUntil}::timestamp(3)
      ELSE login_rate_limits.blocked_until
    END,
    updated_at = ${now}::timestamp(3)
  WHERE login_rate_limits.blocked_until IS NULL
     OR login_rate_limits.blocked_until <= ${now}::timestamp(3)
  RETURNING failed_attempts, blocked_until, window_start
  `;

  const record = result[0];
  if (!record) {
    const existing = await prisma.loginRateLimit.findUnique({
      where: { key },
      select: { blockedUntil: true, failedAttempts: true },
    });
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil(((existing?.blockedUntil?.getTime() ?? now.getTime()) - now.getTime()) / 1000)),
      attempts: existing?.failedAttempts ?? limit + 1,
    };
  }

  if (record.blocked_until) {
    return {
      allowed: false,
      retryAfter: Math.max(1, Math.ceil((record.blocked_until.getTime() - now.getTime()) / 1000)),
      attempts: record.failed_attempts,
    };
  }

  return { allowed: true, retryAfter: 0, attempts: record.failed_attempts };
}

export function isUploadRateLimitStorageError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError || isUniqueConstraintError(error);
}

