import { createHmac, randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";

const WINDOW_MS = 15 * 60 * 1000;
const BLOCK_MS = 15 * 60 * 1000;

export const LOGIN_RATE_LIMITS = {
  email: 5,
  ip: 20,
  shared: 20,
} as const;

type RateLimitType = keyof typeof LOGIN_RATE_LIMITS;

type RateLimitResult = {
  allowed: boolean;
  retryAfter: number;
};

function createTrackingKey(
  type: RateLimitType,
  value: string
): string {
  const secret = process.env.NEXTAUTH_SECRET;

  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not configured");
  }

  const normalized = value.trim().toLowerCase();

  const hash = createHmac("sha256", secret)
    .update(`${type}:${normalized}`)
    .digest("hex");

  return `${type}:${hash}`;
}

export async function consumeLoginAttempt(
  type: RateLimitType,
  value: string
): Promise<RateLimitResult> {
  const key = createTrackingKey(type, value);
  const limit = LOGIN_RATE_LIMITS[type];

  const now = new Date();
  const windowCutoff = new Date(
    now.getTime() - WINDOW_MS
  );
  const blockedUntil = new Date(
    now.getTime() + BLOCK_MS
  );

  const result = await prisma.$queryRaw<
    { failed_attempts: number; blocked_until: Date | null }[]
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
      WHEN login_rate_limits.failed_attempts >= ${limit}
      THEN ${blockedUntil}::timestamp(3)
      ELSE NULL::timestamp(3)
    END,

    updated_at = ${now}::timestamp(3)

  WHERE login_rate_limits.blocked_until IS NULL
     OR login_rate_limits.blocked_until <= ${now}::timestamp(3)

  RETURNING failed_attempts, blocked_until
  `;

  const record = result[0];

  if (!record) {
    const existing = await prisma.loginRateLimit.findUnique({
      where: { key },
      select: { blockedUntil: true },
    });

    return {
      allowed: false,
      retryAfter: Math.max(
        1,
        Math.ceil(
          ((existing?.blockedUntil?.getTime() ??
            now.getTime()) - now.getTime()) / 1000
        )
      ),
    };
  }

  if (record.blocked_until) {
    return {
      allowed: false,
      retryAfter: Math.max(
        1,
        Math.ceil(
          (record.blocked_until.getTime() -
            now.getTime()) / 1000
        )
      ),
    };
  }

  return {
    allowed: true,
    retryAfter: 0,
  };
}

export async function resetEmailLoginAttempts(
  email: string
): Promise<void> {
  const key = createTrackingKey("email", email);

  await prisma.loginRateLimit.deleteMany({
    where: { key },
  });
}

const RETENTION_MS = 24 * 60 * 60 * 1000;

export async function cleanupExpiredLoginAttempts(): Promise<number> {
  const now = new Date();

  const cutoff = new Date(
    now.getTime() - RETENTION_MS
  );

  const result = await prisma.loginRateLimit.deleteMany({
    where: {
      updatedAt: {
        lt: cutoff,
      },
      OR: [
        {
          blockedUntil: null,
        },
        {
          blockedUntil: {
            lte: now,
          },
        },
      ],
    },
  });

  return result.count;
}
