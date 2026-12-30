/**
 * Regression test suite for db-guard.ts (executable, no DB mutations).
 *
 * Covers:
 * - authenticated local PostgreSQL acceptance
 * - authenticated Neon rejection
 * - incorrect database rejection
 * - HTTP embedded credential rejection
 * - NODE_ENV guard
 * - TEST_BASE_URL remote/credential rejection
 */

import assert from "node:assert/strict";

import {
  assertLocalTestDatabase,
  assertTestBaseUrlNotProduction,
  validateLocalTestDatabaseUrl,
} from "../src/lib/db-guard";

type TestCase = { name: string; fn: () => void | Promise<void> };

const tests: TestCase[] = [
  {
    name: "accepts authenticated local PostgreSQL URL for allowlisted test DB",
    fn: () => {
      const out = validateLocalTestDatabaseUrl(
        "postgresql://kavis_app:secret@localhost:5432/kavis_media_test?schema=public",
      );
      assert.equal(out.expectedDatabase, "kavis_media_test");
      assert.equal(out.databaseUrl.hostname, "localhost");
      assert.equal(out.databaseUrl.protocol, "postgresql:");
    },
  },
  {
    name: "rejects authenticated Neon/remote PostgreSQL URL",
    fn: () => {
      assert.throws(
        () =>
          validateLocalTestDatabaseUrl(
            "postgresql://user:pass@ep-example.neon.tech/kavis_media_test?sslmode=require",
          ),
        /localhost hostname/,
      );
    },
  },
  {
    name: "rejects incorrect/non-allowlisted database name on localhost",
    fn: () => {
      assert.throws(
        () =>
          validateLocalTestDatabaseUrl(
            "postgresql://kavis_app:secret@localhost:5432/kavis_prod?schema=public",
          ),
        /Test database not allowed/,
      );
    },
  },
  {
    name: "rejects TEST_BASE_URL with embedded credentials (HTTP)",
    fn: async () => {
      const prev = process.env.TEST_BASE_URL;
      process.env.TEST_BASE_URL = "http://user:pass@localhost:3000";
      try {
        await assert.rejects(
          () => assertTestBaseUrlNotProduction(),
          /must not contain embedded credentials/,
        );
      } finally {
        if (prev === undefined) delete process.env.TEST_BASE_URL;
        else process.env.TEST_BASE_URL = prev;
      }
    },
  },
  {
    name: "rejects non-localhost TEST_BASE_URL (remote endpoint)",
    fn: async () => {
      const prev = process.env.TEST_BASE_URL;
      process.env.TEST_BASE_URL = "https://example.com";
      try {
        await assert.rejects(
          () => assertTestBaseUrlNotProduction(),
          /non-localhost/,
        );
      } finally {
        if (prev === undefined) delete process.env.TEST_BASE_URL;
        else process.env.TEST_BASE_URL = prev;
      }
    },
  },
  {
    name: "rejects when NODE_ENV is not test",
    fn: async () => {
      const env = process.env as Record<string, string | undefined>;
      const prevNodeEnv = env.NODE_ENV;
      const prevDb = env.DATABASE_URL;
      env.NODE_ENV = "development";
      env.DATABASE_URL =
        "postgresql://kavis_app:secret@localhost:5432/kavis_media_test?schema=public";
      try {
        await assert.rejects(
          () => assertLocalTestDatabase(),
          /NODE_ENV=test/,
        );
      } finally {
        if (prevNodeEnv === undefined) delete env.NODE_ENV;
        else env.NODE_ENV = prevNodeEnv;
        if (prevDb === undefined) delete env.DATABASE_URL;
        else env.DATABASE_URL = prevDb;
      }
    },
  },
  {
    name: "rejects invalid DATABASE_URL protocol",
    fn: () => {
      assert.throws(
        () => validateLocalTestDatabaseUrl("mysql://user:pass@localhost:3306/kavis_media_test"),
        /protocol not allowed/,
      );
    },
  },
];

async function main(): Promise<void> {
  let passed = 0;
  const failures: string[] = [];

  for (const test of tests) {
    try {
      await test.fn();
      passed += 1;
      console.log(`PASS: ${test.name}`);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      failures.push(`${test.name}: ${msg}`);
      console.error(`FAIL: ${test.name}`);
      console.error(`  ${msg}`);
    }
  }

  console.log("\n--- Regression Test Summary ---");
  console.log(`Passed: ${passed}`);
  console.log(`Failed: ${failures.length}`);
  console.log(`Total:  ${tests.length}`);

  if (failures.length > 0) {
    process.exitCode = 1;
  }
}

void main().catch((error) => {
  console.error("ERROR:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
