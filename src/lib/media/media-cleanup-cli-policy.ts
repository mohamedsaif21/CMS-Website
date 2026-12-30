export const MEDIA_CLEANUP_TEST_DATABASE = "kavis_media_test";
export const MEDIA_CLEANUP_MAX_CLI_LIMIT = 20;

export type MediaCleanupCliArgs = {
  dryRun: boolean;
  batchSize: number;
  confirmDatabase: string | null;
};

export function parseMediaCleanupCliArgs(argv: readonly string[]): MediaCleanupCliArgs {
  let dryRun = true;
  let batchSize = 20;
  let confirmDatabase: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--execute") {
      dryRun = false;
      continue;
    }
    if (arg === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (arg === "--limit" || arg.startsWith("--limit=")) {
      const raw = arg === "--limit" ? argv[i + 1] : arg.slice("--limit=".length);
      if (arg === "--limit") i += 1;
      if (raw === undefined || !/^[0-9]+$/.test(raw)) {
        throw new Error("Invalid --limit value; expected an integer between 1 and 20");
      }
      batchSize = Number(raw);
      if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > MEDIA_CLEANUP_MAX_CLI_LIMIT) {
        throw new Error("--limit must be an integer between 1 and 20");
      }
      continue;
    }
    if (arg === "--confirm-database" || arg.startsWith("--confirm-database=")) {
      const raw = arg === "--confirm-database" ? argv[i + 1] : arg.slice("--confirm-database=".length);
      if (arg === "--confirm-database") {
        i += 1;
        if (raw === undefined || raw.startsWith("--")) {
          throw new Error("--confirm-database requires an explicit database name value");
        }
      }
      if (
        raw === undefined ||
        raw.length === 0 ||
        raw.length > 63 ||
        raw !== raw.trim() ||
        /\s/.test(raw)
      ) {
        throw new Error(`Invalid --confirm-database value: expected a non-empty database name`);
      }
      confirmDatabase = raw;
      continue;
    }
    throw new Error(
      `Unsupported argument: ${arg}. Allowed flags: --dry-run (default), --execute, --limit=1..20, --confirm-database=<database>`,
    );
  }

  return { dryRun, batchSize, confirmDatabase };
}

export function assertMediaCleanupLoopbackUrl(rawUrl: string | undefined): {
  target: string;
  expectedDatabase: string;
} {
  if (!rawUrl) {
    throw new Error("DATABASE_URL is not configured");
  }
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres:// or postgresql:// protocol");
  }
  const hostname = url.hostname.toLowerCase();
  if (
    hostname !== "localhost" &&
    hostname !== "127.0.0.1" &&
    hostname !== "::1" &&
    hostname !== "[::1]"
  ) {
    throw new Error(`Refusing to run media cleanup against non-local database host: ${url.hostname}`);
  }
  const rawPath = url.pathname.startsWith("/") ? url.pathname.slice(1) : url.pathname;
  if (rawPath.length === 0 || rawPath.includes("/") || rawPath.includes("\\")) {
    throw new Error("DATABASE_URL must specify a single database name in its path");
  }
  let expectedDatabase: string;
  try {
    expectedDatabase = decodeURIComponent(rawPath);
  } catch {
    throw new Error("DATABASE_URL database name encoding is invalid");
  }
  if (
    expectedDatabase.length === 0 ||
    expectedDatabase.length > 63 ||
    expectedDatabase !== expectedDatabase.trim() ||
    /[\s/\\]/.test(expectedDatabase)
  ) {
    throw new Error("DATABASE_URL database name is invalid");
  }
  return {
    target: `${url.hostname}${url.port ? `:${url.port}` : ""}${url.pathname}`,
    expectedDatabase,
  };
}

export function verifyConnectedDatabaseIdentity(
  rows: unknown,
  expectedDatabase: string,
): { databaseName: string; serverAddress: string; serverPort: number | null } {
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error("Could not verify connected database identity: expected exactly one identity row");
  }
  const row = rows[0] as { databaseName?: unknown; serverAddress?: unknown; serverPort?: unknown } | null;
  if (typeof row !== "object" || row === null) {
    throw new Error("Could not verify connected database identity: malformed identity row");
  }
  if (typeof row.databaseName !== "string" || row.databaseName !== expectedDatabase) {
    throw new Error(
      `Connected database identity mismatch: expected "${expectedDatabase}" but connected to "${String(row.databaseName)}"`,
    );
  }
  const rawAddress = typeof row.serverAddress === "string" ? row.serverAddress : "";
  const normalizedAddress = (rawAddress.split("/")[0] ?? "").trim();
  if (normalizedAddress !== "127.0.0.1" && normalizedAddress !== "::1") {
    throw new Error(
      `Refusing to run media cleanup against unverified or non-loopback connected server address: ${String(row.serverAddress)}`,
    );
  }
  const serverPort =
    typeof row.serverPort === "number"
      ? row.serverPort
      : typeof row.serverPort === "string" && /^[0-9]+$/.test(row.serverPort)
        ? Number(row.serverPort)
        : null;
  return { databaseName: row.databaseName, serverAddress: normalizedAddress, serverPort };
}

export function assertMediaCleanupExecuteConfirmation(params: {
  dryRun: boolean;
  databaseName: string;
  confirmDatabase: string | null;
}): void {
  const { dryRun, databaseName, confirmDatabase } = params;
  if (dryRun) return;
  if (databaseName === MEDIA_CLEANUP_TEST_DATABASE) {
    if (confirmDatabase === null || confirmDatabase === databaseName) return;
    throw new Error(
      `Refusing --execute: --confirm-database "${confirmDatabase}" does not match connected database "${databaseName}"`,
    );
  }
  if (confirmDatabase === databaseName) return;
  throw new Error(
    `Refusing --execute against non-test database "${databaseName}" without explicit confirmation; pass --confirm-database=${databaseName} to confirm`,
  );
}
