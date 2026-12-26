
import "dotenv/config";

import { prisma } from "../src/lib/db";
import {
  cleanupExpiredLoginAttempts,
} from "../src/lib/rate-limit";

async function main() {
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
