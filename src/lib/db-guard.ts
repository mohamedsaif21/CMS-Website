import { prisma } from "./db";

export type TestDatabase = "kavis_media_test" | "kavis_recovery" | "kavis_construction";

const TEST_DATABASE_PATHNAMES: ReadonlySet<string> = new Set([
  "/kavis_media_test",
  "/kavis_recovery",
  "/kavis_construction",
]);

const ALLOWED_DATABASE_PROTOCOLS: ReadonlySet<string> = new Set([
  "postgres:",
  "postgresql:",
]);
const ALLOWED_BASE_URL_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);
const LOCALHOST_HOSTNAMES: ReadonlySet<string> = new Set(["localhost", "127.0.0.1", "::1"]);

function isLocalHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    LOCALHOST_HOSTNAMES.has(normalized) ||
    /^::1$|^127\.0\.0\.1$|^localhost$/i.test(normalized)
  );
}

function redactDatabaseUrl(databaseUrl: URL): string {
  return `${databaseUrl.protocol}//${databaseUrl.hostname}${databaseUrl.pathname}`;
}

export function validateLocalTestDatabaseUrl(
  databaseUrlString: string,
): { databaseUrl: URL; expectedDatabase: string } {
  let databaseUrl: URL;
  try {
    databaseUrl = new URL(databaseUrlString);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }

  if (!ALLOWED_DATABASE_PROTOCOLS.has(databaseUrl.protocol)) {
    throw new Error(
      `DATABASE_URL protocol not allowed. Allowed: ${[...ALLOWED_DATABASE_PROTOCOLS].join(", ")}.`,
    );
  }

  if (!isLocalHost(databaseUrl.hostname)) {
    throw new Error(
      `Test database requires localhost hostname. Detected host: ${databaseUrl.hostname}`,
    );
  }

  const allowed = TEST_DATABASE_PATHNAMES.has(databaseUrl.pathname);
  if (!allowed) {
    const allowedList = [...TEST_DATABASE_PATHNAMES].join(", ");
    throw new Error(
      `Test database not allowed. Allowed pathnames: ${allowedList}. ` +
        `Detected database: ${databaseUrl.pathname}`,
    );
  }

  return { databaseUrl, expectedDatabase: databaseUrl.pathname.slice(1) };
}

export async function assertLocalTestDatabase(): Promise<void> {
  if (process.env.NODE_ENV !== "test") {
    throw new Error(
      "Database-backed tests require NODE_ENV=test. " +
        "Do not run test scripts against production or development databases.",
    );
  }

  const databaseUrlString = process.env.DATABASE_URL;
  if (!databaseUrlString) {
    throw new Error("DATABASE_URL is not configured");
  }

  const { databaseUrl, expectedDatabase } = validateLocalTestDatabaseUrl(databaseUrlString);

  const [{ currentDatabase }] = await prisma.$queryRaw<
    { currentDatabase: string }[]
  >`SELECT current_database() AS "currentDatabase"`;
  if (currentDatabase !== expectedDatabase) {
    throw new Error(
      `Database mismatch: expected "${expectedDatabase}", got "${currentDatabase}" (${redactDatabaseUrl(databaseUrl)})`,
    );
  }
}

export async function assertTestBaseUrlNotProduction(): Promise<void> {
  const testBaseUrl = process.env.TEST_BASE_URL;
  if (!testBaseUrl) return; // No TEST_BASE_URL set; OK (scripts use localhost default)

  try {
    const url = new URL(testBaseUrl);

    // Reject malformed URLs (already handled by URL constructor, but double-check)
    if (!ALLOWED_BASE_URL_PROTOCOLS.has(url.protocol)) {
      throw new Error(
        `TEST_BASE_URL protocol not allowed. Allowed: ${[...ALLOWED_BASE_URL_PROTOCOLS].join(", ")}. Detected: ${url.protocol}`,
      );
    }

    // Reject embedded credentials in TEST_BASE_URL
    if (url.username.length > 0 || url.password.length > 0) {
      throw new Error("TEST_BASE_URL must not contain embedded credentials.");
    }

    // Reject non-localhost endpoints (remote redirect/production target risk)
    if (!isLocalHost(url.hostname)) {
      const scheme = url.protocol === "https:" ? "HTTPS" : "HTTP";
      throw new Error(
        `TEST_BASE_URL points to a non-localhost ${scheme} endpoint. Detected host: ${url.hostname}. ` +
          "Set TEST_BASE_URL to localhost or remove for local-only execution.",
      );
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("TEST_BASE_URL is malformed and cannot be parsed.");
    }
    throw error;
  }
}
