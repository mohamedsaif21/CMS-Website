import { createHmac, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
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
  attempts: number;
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

  RETURNING failed_attempts, blocked_until
  `;

  const record = result[0];

  if (!record) {
    const existing = await prisma.loginRateLimit.findUnique({
      where: { key },
      select: { blockedUntil: true, failedAttempts: true },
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
      attempts: existing?.failedAttempts ?? limit + 1,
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
      attempts: record.failed_attempts,
    };
  }

  return {
    allowed: true,
    retryAfter: 0,
    attempts: record.failed_attempts,
  };
}

export async function resetEmailLoginAttempts(
  email: string,
  consumedAttempts?: number
): Promise<void> {
  const key = createTrackingKey("email", email);
  const now = new Date();
  const hasConsumedAttempts =
    typeof consumedAttempts === "number" &&
    Number.isInteger(consumedAttempts) &&
    consumedAttempts > 0;

  // Atomic conditional clear: only clear when no newer attempts were recorded after
  // this successful login consumed its slot. This prevents erasing concurrent failures.
  if (hasConsumedAttempts) {
    await prisma.$executeRaw`
      UPDATE login_rate_limits
      SET failed_attempts = 0,
          window_start = ${now}::timestamp(3),
          blocked_until = NULL,
          updated_at = ${now}::timestamp(3)
      WHERE key = ${key}
        AND failed_attempts <= ${consumedAttempts}
        AND (
          blocked_until IS NULL
          OR blocked_until <= ${now}::timestamp(3)
        )
    `;
    return;
  }

  await prisma.$executeRaw`
    UPDATE login_rate_limits
    SET failed_attempts = 0,
        window_start = ${now}::timestamp(3),
        blocked_until = NULL,
        updated_at = ${now}::timestamp(3)
    WHERE key = ${key}
      AND (
        blocked_until IS NULL
        OR blocked_until <= ${now}::timestamp(3)
      )
  `;
}

export async function deleteLoginAttemptRecord(
  type: RateLimitType,
  value: string
): Promise<void> {
  const key = createTrackingKey(type, value);
  await prisma.loginRateLimit.deleteMany({ where: { key } });
}

export async function resetLoginAttempts(
  type: RateLimitType,
  value: string
): Promise<void> {
  const key = createTrackingKey(type, value);
  const now = new Date();

  await prisma.$executeRaw`
    DELETE FROM login_rate_limits
    WHERE key = ${key}
      AND (
        blocked_until IS NULL
        OR blocked_until <= ${now}::timestamp(3)
      )
  `;
}

export async function getLoginThrottleDelayMs(
  type: RateLimitType,
  value: string
): Promise<number> {
  const key = createTrackingKey(type, value);
  const now = new Date();
  const windowCutoff = new Date(now.getTime() - WINDOW_MS);

  const record = await prisma.loginRateLimit.findUnique({
    where: { key },
    select: {
      failedAttempts: true,
      windowStart: true,
      blockedUntil: true,
    },
  });

  if (!record) {
    return 0;
  }

  if (record.blockedUntil && record.blockedUntil > now) {
    return Math.max(1, record.blockedUntil.getTime() - now.getTime());
  }

  if (record.windowStart <= windowCutoff) {
    return 0;
  }

  const steps = Math.max(0, record.failedAttempts - 2);
  return Math.min(4000, steps * 250);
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

export function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
