import "dotenv/config";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";

import { prisma } from "../src/lib/db";
import {
  consumeLoginAttempt,
  getLoginThrottleDelayMs,
  resetEmailLoginAttempts,
  resetLoginAttempts,
} from "../src/lib/rate-limit";

function keyFor(type: "email" | "ip" | "shared", value: string) {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not configured");
  const normalized = value.trim().toLowerCase();
  return `${type}:${createHmac("sha256", secret).update(`${type}:${normalized}`).digest("hex")}`;
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Do not run this test in production");
  }

  const databaseUrl = new URL(process.env.DATABASE_URL ?? "");
  if (
    databaseUrl.hostname !== "localhost" ||
    databaseUrl.pathname !== "/kavis_construction"
  ) {
    throw new Error("Local development database required");
  }

  const email = `reset-race-${randomUUID()}@example.com`;
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  const badEmail = `bad-${randomUUID()}@example.com`;
  const expEmail = `expiry-${randomUUID()}@example.com`;
  const throttleEmail = `throttle-${randomUUID()}@example.com`;
  const blockedIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const keys = [
    keyFor("email", email),
    keyFor("ip", ip),
    keyFor("email", badEmail),
    keyFor("email", expEmail),
    keyFor("email", throttleEmail),
    keyFor("ip", blockedIp),
  ];

  try {
    await consumeLoginAttempt("email", email);
    await consumeLoginAttempt("email", email);
    await consumeLoginAttempt("ip", ip);

    const [resetResult, attemptResult] = await Promise.allSettled([
      resetEmailLoginAttempts(email),
      consumeLoginAttempt("email", email),
    ]);

    assert.equal(resetResult.status, "fulfilled");
    assert.equal(attemptResult.status, "fulfilled");

    // After concurrent reset+attempt, counter must not be stale pre-reset value (2).
    const probe = await consumeLoginAttempt("email", email);
    assert.equal(probe.allowed, true);
    const emailRecord = await prisma.loginRateLimit.findUnique({ where: { key: keyFor("email", email) } });
    assert.ok(emailRecord);
    assert.ok(emailRecord.failedAttempts <= 2);

    // Client/IP counter independent.
    const ipSecond = await consumeLoginAttempt("ip", ip);
    assert.equal(ipSecond.allowed, true);
    const ipRecord = await prisma.loginRateLimit.findUnique({ where: { key: keyFor("ip", ip) } });
    assert.ok(ipRecord);
    assert.equal(ipRecord.failedAttempts, 2);

    // Malformed/invalid attempts consume email bucket (simulated via direct consume calls).
    for (let i = 0; i < 5; i++) {
      const r = await consumeLoginAttempt("email", badEmail);
      assert.equal(r.allowed, true);
    }
    const blocked = await consumeLoginAttempt("email", badEmail);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfter > 0);

    // Expiry behavior.
    for (let i = 0; i < 6; i++) {
      await consumeLoginAttempt("email", expEmail);
    }
    const blockedNow = await consumeLoginAttempt("email", expEmail);
    assert.equal(blockedNow.allowed, false);
    await prisma.loginRateLimit.update({
      where: { key: keyFor("email", expEmail) },
      data: {
        blockedUntil: new Date(Date.now() - 1000),
        windowStart: new Date(Date.now() - 16 * 60 * 1000),
      },
    });
    const afterExpiry = await consumeLoginAttempt("email", expEmail);
    assert.equal(afterExpiry.allowed, true);

    // Throttle delay signal exists.
    await consumeLoginAttempt("email", throttleEmail);
    await consumeLoginAttempt("email", throttleEmail);
    await consumeLoginAttempt("email", throttleEmail);
    const delay = await getLoginThrottleDelayMs("email", throttleEmail);
    assert.ok(delay >= 250);

    // Selective reset keeps active block.
    for (let i = 0; i < 21; i++) {
      await consumeLoginAttempt("ip", blockedIp);
    }
    await resetLoginAttempts("ip", blockedIp);
    const stillBlocked = await consumeLoginAttempt("ip", blockedIp);
    assert.equal(stillBlocked.allowed, false);

    console.log("PASS: reset race/concurrency safety");
    console.log("PASS: malformed/invalid attempts consume limits");
    console.log("PASS: restriction expiry");
    console.log("PASS: selective counter reset preserves active block");
    console.log("PASS: throttle delay computed");
  } finally {
    await prisma.loginRateLimit.deleteMany({ where: { key: { in: keys } } });
  }
}

main()
  .catch((error) => {
    console.error("TEST FAILED:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });