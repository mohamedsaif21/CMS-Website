
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";

import { prisma } from "../src/lib/db";
import { consumeLoginAttempt } from "../src/lib/rate-limit";

async function main() {
  const databaseUrl = new URL(
    process.env.DATABASE_URL ?? ""
  );

  if (
    process.env.NODE_ENV === "production" ||
    databaseUrl.hostname !== "localhost" ||
    databaseUrl.pathname !== "/kavis_construction"
  ) {
    throw new Error("Local development database required");
  }

  const secret = process.env.NEXTAUTH_SECRET;

  if (!secret) {
    throw new Error("NEXTAUTH_SECRET is not configured");
  }

  const identifier = `shared-test-${randomUUID()}`;

  const key = `shared:${createHmac("sha256", secret)
    .update(`shared:${identifier}`)
    .digest("hex")}`;

  try {
    console.log("Starting shared rate-limit test...");

    const results = await Promise.allSettled(
      Array.from({ length: 25 }, () =>
        consumeLoginAttempt("shared", identifier)
      )
    );

    const completed = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value] : []
    );

    const allowed = completed.filter(
      (result) => result.allowed
    ).length;

    const blocked = completed.filter(
      (result) => !result.allowed
    ).length;

    const errors = results.filter(
      (result) => result.status === "rejected"
    ).length;

    console.table({
      totalRequests: results.length,
      allowed,
      blocked,
      errors,
    });

    assert.equal(errors, 0);
    assert.equal(allowed, 20);
    assert.equal(blocked, 5);

    const record = await prisma.loginRateLimit.findUnique({
      where: { key },
    });

    assert.ok(record);
    assert.equal(record.failedAttempts, 21);
    assert.ok(record.blockedUntil);
    assert.ok(record.blockedUntil.getTime() > Date.now());

    console.log("PASS: Shared rate-limit threshold verified.");
    console.log("PASS: Temporary restriction verified.");
  } finally {
    await prisma.loginRateLimit.deleteMany({
      where: { key },
    });

    console.log("Test record cleaned up.");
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
