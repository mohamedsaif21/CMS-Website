
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

import { prisma } from "../src/lib/db";
import {
  cleanupExpiredLoginAttempts,
} from "../src/lib/rate-limit";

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

  const prefix = `cleanup-test:${randomUUID()}`;
  const now = Date.now();
  const HOUR = 60 * 60 * 1000;

  const scenarios = [
    {
      name: "Recent record",
      age: 2,
      blockedUntil: null,
      shouldRemain: true,
    },
    {
      name: "Recent expired record",
      age: 12,
      blockedUntil: new Date(now - HOUR),
      shouldRemain: true,
    },
    {
      name: "Stale record",
      age: 25,
      blockedUntil: null,
      shouldRemain: false,
    },
    {
      name: "Stale expired record",
      age: 48,
      blockedUntil: new Date(now - HOUR),
      shouldRemain: false,
    },
    {
      name: "Stale actively blocked record",
      age: 48,
      blockedUntil: new Date(now + HOUR),
      shouldRemain: true,
    },
  ];

  try {
    console.log("Creating temporary test records...");

    await prisma.loginRateLimit.createMany({
      data: scenarios.map((scenario, index) => ({
        key: `${prefix}:${index}`,
        failedAttempts: 3,
        windowStart: new Date(
          now - scenario.age * HOUR
        ),
        createdAt: new Date(
          now - scenario.age * HOUR
        ),
        updatedAt: new Date(
          now - scenario.age * HOUR
        ),
        blockedUntil: scenario.blockedUntil,
      })),
    });

    console.log("Running cleanup utility...");

    const deletedCount =
      await cleanupExpiredLoginAttempts();

    const remaining =
      await prisma.loginRateLimit.findMany({
        where: {
          key: {
            startsWith: prefix,
          },
        },
      });

    const remainingKeys = new Set(
      remaining.map((record) => record.key)
    );

    scenarios.forEach((scenario, index) => {
      const exists = remainingKeys.has(
        `${prefix}:${index}`
      );

      assert.equal(
        exists,
        scenario.shouldRemain,
        scenario.name
      );

      console.log(`PASS: ${scenario.name}`);
    });

    assert.equal(remaining.length, 3);
    assert.ok(deletedCount >= 2);

    console.table({
      testRecords: scenarios.length,
      testRecordsDeleted:
        scenarios.length - remaining.length,
      testRecordsPreserved: remaining.length,
      totalDatabaseRecordsDeleted: deletedCount,
    });

    console.log("PASS: All cleanup tests completed.");
  } finally {
    await prisma.loginRateLimit.deleteMany({
      where: {
        key: {
          startsWith: prefix,
        },
      },
    });

    console.log("Temporary test records removed.");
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
