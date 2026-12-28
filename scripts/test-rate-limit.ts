import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";

import { prisma } from "../src/lib/db";
import {
  consumeLoginAttempt,
  deleteLoginAttemptRecord,
} from "../src/lib/rate-limit";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Do not run this test in production");
  }

  const databaseUrl = new URL(
    process.env.DATABASE_URL ?? ""
  );

  // Allowlisted databases for test execution, retaining localhost and production restrictions
  const allowedDatabases = ["/kavis_construction", "/kavis_recovery"];
  if (
    databaseUrl.hostname !== "localhost" ||
    !allowedDatabases.includes(databaseUrl.pathname)
  ) {
    throw new Error(
      `Test database not allowed. Allowed: ${allowedDatabases.join(", ")}. ` +
        `Detected: ${databaseUrl.pathname} at ${databaseUrl.hostname}`
    );
  }

  // Preflight collision detection: calculate tracking key using HMAC normalization
  // convention and verify no existing record before entering mutation block.
  const testEmail = `rate-limit-${randomUUID()}@example.com`;
  const normalizedEmail = testEmail.trim().toLowerCase();
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("NEXTAUTH_SECRET is not configured");
  const testKey = `email:${createHmac("sha256", secret)
    .update(`email:${normalizedEmail}`)
    .digest("hex")}`;

  const existingKey = await prisma.loginRateLimit.findUnique({
    where: { key: testKey },
  });
  if (existingKey) {
    throw new Error(
      `Key collision detected for test email ${testEmail}. Aborting to prevent data corruption.`
    );
  }

  try {
    console.log("Starting concurrent rate-limit test...");

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () =>
        consumeLoginAttempt("email", testEmail)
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
    assert.equal(allowed, 5);
    assert.equal(blocked, 5);

    console.log("PASS: Concurrent rate limiting works.");
  } finally {
    await deleteLoginAttemptRecord("email", testEmail);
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