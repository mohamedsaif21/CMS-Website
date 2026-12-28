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
  const allowedDatabases = [
    "/kavis_construction",
    "/kavis_recovery",
  ];
  if (
    databaseUrl.hostname !== "localhost" ||
    !allowedDatabases.includes(databaseUrl.pathname)
  ) {
    throw new Error("Local development database required");
  }

  const raceEmail = `race-${randomUUID()}@example.com`;
  const staleResetEmail = `stale-reset-${randomUUID()}@example.com`;
  const crossWindowEmail = `cross-window-${randomUUID()}@example.com`;
  const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
  const badEmail = `bad-${randomUUID()}@example.com`;
  const expEmail = `expiry-${randomUUID()}@example.com`;
  const throttleEmail = `throttle-${randomUUID()}@example.com`;
  const blockedIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
  const keys = [
    keyFor("email", raceEmail),
    keyFor("email", staleResetEmail),
    keyFor("email", crossWindowEmail),
    keyFor("ip", ip),
    keyFor("email", badEmail),
    keyFor("email", expEmail),
    keyFor("email", throttleEmail),
    keyFor("ip", blockedIp),
  ];

  // Preflight collision detection: check for existing tracking keys before entering try block.
  const keyCollisionCount = await prisma.loginRateLimit.count({
    where: { key: { in: keys } },
  });
  if (keyCollisionCount > 0) {
    throw new Error(
      `Test aborted: ${keyCollisionCount} existing record(s) found matching generated tracking keys. ` +
        "Abort to prevent data corruption."
    );
  }

  try {
    // Race: conditional reset and concurrent failed attempt must preserve attempt accounting.
    await consumeLoginAttempt("email", raceEmail);
    const secondRaceAttempt = await consumeLoginAttempt("email", raceEmail);
    await consumeLoginAttempt("ip", ip);

    const [resetResult, attemptResult] = await Promise.allSettled([
      resetEmailLoginAttempts(
        raceEmail,
        secondRaceAttempt.attempts,
        secondRaceAttempt.windowStart
      ),
      consumeLoginAttempt("email", raceEmail),
    ]);

    assert.equal(resetResult.status, "fulfilled");
    assert.equal(attemptResult.status, "fulfilled");

    const probe = await consumeLoginAttempt("email", raceEmail);
    assert.equal(probe.allowed, true);
    const raceRecord = await prisma.loginRateLimit.findUnique({ where: { key: keyFor("email", raceEmail) } });
    assert.ok(raceRecord);
    assert.ok(raceRecord.failedAttempts <= 4);

    // Stale reset must NOT erase a newer failed attempt that happened after the successful attempt consumed its slot.
    const successAttempt = await consumeLoginAttempt("email", staleResetEmail); // attempt #1 (simulated successful login)
    assert.equal(successAttempt.allowed, true);
    const newerFailure = await consumeLoginAttempt("email", staleResetEmail); // attempt #2 happened before reset executes
    assert.equal(newerFailure.allowed, true);
    await resetEmailLoginAttempts(
      staleResetEmail,
      successAttempt.attempts,
      successAttempt.windowStart
    );
    const staleRecord = await prisma.loginRateLimit.findUnique({ where: { key: keyFor("email", staleResetEmail) } });
    assert.ok(staleRecord);
    assert.equal(staleRecord.failedAttempts, 2);
    console.log("PASS: stale reset does not erase newer concurrent failure");

    // Cross-window: a stale successful reset must not clear failures recorded after window renewal.
    const firstWindow = await consumeLoginAttempt("email", crossWindowEmail);
    assert.equal(firstWindow.allowed, true);
    await prisma.loginRateLimit.update({
      where: { key: keyFor("email", crossWindowEmail) },
      data: {
        windowStart: new Date(Date.now() - 16 * 60 * 1000),
      },
    });
    const renewedWindow = await consumeLoginAttempt("email", crossWindowEmail);
    assert.equal(renewedWindow.allowed, true);
    assert.ok(renewedWindow.windowStart.getTime() > firstWindow.windowStart.getTime());
    await resetEmailLoginAttempts(
      crossWindowEmail,
      firstWindow.attempts,
      firstWindow.windowStart
    );
    const crossWindowRecord = await prisma.loginRateLimit.findUnique({
      where: { key: keyFor("email", crossWindowEmail) },
    });
    assert.ok(crossWindowRecord);
    assert.equal(crossWindowRecord.failedAttempts, 1);
    await resetEmailLoginAttempts(
      crossWindowEmail,
      renewedWindow.attempts,
      renewedWindow.windowStart
    );
    const clearedRecord = await prisma.loginRateLimit.findUnique({
      where: { key: keyFor("email", crossWindowEmail) },
    });
    assert.ok(clearedRecord);
    assert.equal(clearedRecord.failedAttempts, 0);
    console.log("PASS: cross-window stale reset does not erase renewed window failures");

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