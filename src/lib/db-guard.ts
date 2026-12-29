import { Prisma } from "@/generated/prisma/client";
import { prisma } from "./db";

export type TestDatabase = "kavis_media_test" | "kavis_recovery" | "kavis_construction";

const TEST_DATABASE_PATHNAMES: ReadonlySet<string> = new Set([
  "/kavis_media_test",
  "/kavis_recovery",
  "/kavis_construction",
]);

const ALLOWED_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);
const LOCALHOST_HOSTNAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "::1"]);

export async function assertLocalTestDatabase(): Promise<void> {
  // 1. Require NODE_ENV=test
  if (process.env.NODE_ENV !== "test") {
    throw new Error(
      "Database-backed tests require NODE_ENV=test. " +
        "Do not run test scripts against production or development databases."
    );
  }

  // 2. Require DATABASE_URL is configured
  const databaseUrlString = process.env.DATABASE_URL;
  if (!databaseUrlString) {
    throw new Error("DATABASE_URL is not configured");
  }

  let databaseUrl: URL;
  try {
    databaseUrl = new URL(databaseUrlString);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }

  // 3. Reject embedded credentials in DATABASE_URL
  if (databaseUrl.username.length > 0) {
    throw new Error(
      "DATABASE_URL must not contain embedded credentials. " +
        "Use connection pooling or environment-based authentication."
    );
  }

  // 4. Require localhost hostname (IPv4, IPv6, or ::1)
  if (
    !LOCALHOST_HOSTNAMES.has(databaseUrl.hostname.toLowerCase()) &&
    !databaseUrl.hostname.match(
      /^::ffff:0:0|::1|127\.0\.0\.1|localhost$/i
    )
  ) {
    throw new Error(
      `Test database requires localhost hostname. Detected: ${databaseUrl.hostname}`
    );
  }

  // 5. Require allowlisted test database pathname
  const allowed = TEST_DATABASE_PATHNAMES.has(databaseUrl.pathname);
  if (!allowed) {
    const allowedList = [...TEST_DATABASE_PATHNAMES].join(", ");
    throw new Error(
      `Test database not allowed. Allowed pathnames: ${allowedList}. ` +
        `Detected: ${databaseUrl.pathname} at ${databaseUrl.hostname}`
    );
  }

  // 6. Verify current_database() matches the expected database
  const [{ currentDatabase }] = await prisma.$queryRaw<
    { currentDatabase: string }[]
  >`SELECT current_database() AS "currentDatabase"`;
  if (currentDatabase !== databaseUrl.pathname.slice(1)) {
    throw new Error(
      `Database mismatch: expected "${databaseUrl.pathname.slice(1)}", ` +
        `got "${currentDatabase}"`
    );
  }
}

export async function assertTestBaseUrlNotProduction(): Promise<void> {
  const testBaseUrl = process.env.TEST_BASE_URL;
  if (!testBaseUrl) return; // No TEST_BASE_URL set; OK (scripts use localhost default)

  try {
    const url = new URL(testBaseUrl);

    // Reject malformed URLs (already handled by URL constructor, but double-check)
    if (!ALLOWED_PROTOCOLS.has(url.protocol)) {
      throw new Error(
        `TEST_BASE_URL protocol not allowed. Allowed: ${[...ALLOWED_PROTOCOLS].join(
          ", "
        )}. Detected: ${url.protocol}`
      );
    }

    // Reject embedded credentials in TEST_BASE_URL
    if (url.username.length > 0) {
      throw new Error(
        "TEST_BASE_URL must not contain embedded credentials."
      );
    }

    // Reject non-localhost HTTPS endpoints (the critical production guard)
    if (url.protocol === "https:" && !LOCALHOST_HOSTNAMES.has(url.hostname.toLowerCase())) {
      throw new Error(
        `TEST_BASE_URL points to a non-localhost HTTPS endpoint (potentially production). ` +
          `Detected: ${testBaseUrl}. ` +
          "Set TEST_BASE_URL to a localhost or test environment URL."
      );
    }

    // Reject non-localhost HTTP endpoints (same-origin redirect risk)
    if (url.protocol === "http:" && !LOCALHOST_HOSTNAMES.has(url.hostname.toLowerCase())) {
      throw new Error(
        `TEST_BASE_URL points to a non-localhost HTTP endpoint. ` +
          `Detected: ${testBaseUrl}. ` +
          "Set TEST_BASE_URL to localhost or remove for local-only execution."
      );
    }

    // Optional: warn if TEST_BASE_URL uses HTTP even to localhost (insecure for production-like flows)
    if (url.protocol === "http:" && LOCALHOST_HOSTNAMES.has(url.hostname.toLowerCase())) {
      // Allow but log; scripts handle this at their discretion
    }

  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error(
        `TEST_BASE_URL is malformed and cannot be parsed: ${testBaseUrl}`
      );
    }
    throw error;
  }
}
