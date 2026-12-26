
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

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

  if (
    databaseUrl.hostname !== "localhost" ||
    databaseUrl.pathname !== "/kavis_construction"
  ) {
    throw new Error("Local development database required");
  }

  const testEmail = `rate-limit-${randomUUID()}@example.com`;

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

  