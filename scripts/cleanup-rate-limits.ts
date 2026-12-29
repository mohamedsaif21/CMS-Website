
import "dotenv/config";

import { input } from "@inquirer/prompts";
import { prisma } from "../src/lib/db";
import {
  cleanupExpiredLoginAttempts,
} from "../src/lib/rate-limit";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const url = new URL(databaseUrl);
    if (
      url.hostname !== "localhost" &&
      url.hostname !== "127.0.0.1" &&
      !url.hostname.match(/::1|localhost/i)
    ) {
      const proceed = await input({
        message:
          "Database URL targets a remote host: " +
          url.hostname +
          ". Proceed with rate-limit cleanup anyway? (y/N)",
        default: "N",
      });
      if (proceed.toLowerCase() !== "y") {
        console.error("Rate-limit cleanup aborted: remote database target denied.");
        process.exitCode = 1;
        return;
      }
      console.warn("⚠️  Rate-limit cleanup proceeding against remote database: " + url.hostname);
    }
  }
  console.log("Starting rate-limit cleanup...");

  const deletedCount =
    await cleanupExpiredLoginAttempts();

  console.log(
    `Cleanup completed. Deleted records: ${deletedCount}`
  );
}

main()
  .catch((error) => {
    console.error(
      "Rate-limit cleanup failed:",
      error instanceof Error
        ? error.name
        : "Unknown error"
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
