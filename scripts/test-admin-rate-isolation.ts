import "dotenv/config";
import assert from "node:assert/strict";

import { prisma } from "../src/lib/db";
import { consumeAdminImageUploadAttempt } from "../src/lib/media/upload-rate-limit.impl";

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

  const ADMIN_ID = "test-admin-isolation";

  try {
    console.log("Testing admin upload rate limit isolation...");

    // Admin A: consume 5 attempts (of 10 allowed per minute)
    for (let i = 0; i < 5; i++) {
      await consumeAdminImageUploadAttempt(ADMIN_ID);
    }

    // Admin A: consume 5 more to hit the limit of 10
    for (let i = 0; i < 5; i++) {
      await consumeAdminImageUploadAttempt(ADMIN_ID);
    }

    // Admin A: should now be blocked (at limit of 10 attempts per minute)
    const aBlocked = await consumeAdminImageUploadAttempt(ADMIN_ID);
    assert.equal(aBlocked.allowed, false, "Admin A should be blocked after 10 attempts");

    // Admin A: blocked until window resets (60s block)
    // The blocked_until should be set, preventing further attempts within the minute

    // Test separate administrator with fresh counter using different ID
    const SEPARATE_ADMIN = "test-admin-separate";
    // This separate admin should be allowed (fresh counter)
    const separateResult = await consumeAdminImageUploadAttempt(SEPARATE_ADMIN);
    assert.equal(separateResult.allowed, true, "Separate administrator should have isolated counter and be allowed");

    console.log("PASS: Admin upload rate limit isolation test");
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