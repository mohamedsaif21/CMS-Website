import "dotenv/config";
import {
  assertMediaCleanupExecuteConfirmation,
  assertMediaCleanupLoopbackUrl,
  parseMediaCleanupCliArgs,
  verifyConnectedDatabaseIdentity,
} from "../src/lib/media/media-cleanup-cli-policy";

async function main(): Promise<void> {
  const { dryRun, batchSize, confirmDatabase } = parseMediaCleanupCliArgs(process.argv.slice(2));
  const { target, expectedDatabase } = assertMediaCleanupLoopbackUrl(process.env.DATABASE_URL);

  const { prisma } = await import("../src/lib/db");

  try {
    const identityRows = await prisma.$queryRaw<
      Array<{ databaseName: string; serverAddress: string | null; serverPort: number | null }>
    >`SELECT current_database() AS "databaseName", host(inet_server_addr()) AS "serverAddress", inet_server_port() AS "serverPort"`;
    const verified = verifyConnectedDatabaseIdentity(identityRows, expectedDatabase);
    assertMediaCleanupExecuteConfirmation({
      dryRun,
      databaseName: verified.databaseName,
      confirmDatabase,
    });

    const { runMediaLifecycleCleanup } = await import("../src/lib/media/media-cleanup");
    const report = await runMediaLifecycleCleanup(
      { dryRun, batchSize },
      { db: prisma },
    );
    console.log(
      JSON.stringify(
        {
          target,
          database: verified.databaseName,
          mode: dryRun ? "dry-run" : "execute",
          report,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

function sanitizeCliMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted-database-url]")
    .replace(/https?:\/\/\S+/gi, "[redacted-url]")
    .slice(0, 400);
}

main().catch((error: unknown) => {
  console.error(`Media cleanup failed: ${sanitizeCliMessage(error)}`);
  process.exitCode = 1;
});
