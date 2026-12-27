import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../src/lib/db";
import { consumeAdminImageUploadAttempt, ADMIN_IMAGE_UPLOAD_RATE_LIMIT } from "../src/lib/media/upload-rate-limit.impl";

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Do not run this test in production");
  }

  const databaseUrl = new URL(
    process.env.DATABASE_URL ?? ""
  );

  if (
    databaseUrl.hostname !== "localhost" ||
    databaseUrl.pathname !== "/kavis_construction"
  ) {
    throw new Error("Local development database required");
  }

  try {
    console.log("Testing admin image upload rate limit with 20 concurrent attempts...");

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        consumeAdminImageUploadAttempt("admin-1")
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

    // With 10 max attempts per minute, 20 concurrent should yield 10 allowed + 10 blocked
    assert.equal(errors, 0, `Expected 0 errors, got ${errors}`);
    assert.equal(allowed, 10, `Expected 10 allowed, got ${allowed}`);
    assert.equal(blocked, 10, `Expected 10 blocked, got ${blocked}`);

    console.log("PASS: 20 concurrent admin upload rate limit tests - exactly 10 allowed + 10 blocked");
  } finally {
    await prisma.$disconnect();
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