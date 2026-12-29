
import "dotenv/config";

import { input, password } from "@inquirer/prompts";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";
import { createAdminSchema } from "../src/validations/auth";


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
          ". Proceed anyway? (y/N)",
        default: "N",
      });
      if (proceed.toLowerCase() !== "y") {
        console.error("Admin creation aborted: remote database target denied.");
        process.exitCode = 1;
        return;
      }
      console.warn(
        "⚠️  Admin creation proceeding against remote database: " +
          url.hostname
      );
    }
  }
  console.log("\n====================================");
  console.log(" KAVIS CONSTRUCTION - ADMIN SETUP");
  console.log("====================================\n");

  const name = await input({
    message: "Administrator name:",
  });

  const email = await input({
    message: "Email address:",
  });

  const adminPassword = await password({
    message: "Password:",
    mask: "*",
  });

  const confirmPassword = await password({
    message: "Confirm password:",
    mask: "*",
  });

  // Validate administrator details
  const result = createAdminSchema.safeParse({
    name,
    email,
    password: adminPassword,
    confirmPassword,
  });

  if (!result.success) {
    console.error("\nValidation failed:");

    for (const issue of result.error.issues) {
      console.error(`- ${issue.message}`);
    }

    process.exitCode = 1;
    return;
  }

  const data = result.data;

  // Check for an existing administrator
  const existingUser = await prisma.user.findUnique({
    where: {
      email: data.email,
    },
    select: {
      id: true,
    },
  });

  if (existingUser) {
    console.error("\nAn account with this email already exists.");
    process.exitCode = 1;
    return;
  }

  console.log("\nHashing password...");

  const passwordHash = await hashPassword(data.password);

  console.log("Creating administrator...");

  const admin = await prisma.user.create({
    data: {
      name: data.name,
      email: data.email,
      passwordHash,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
      createdAt: true,
    },
  });

  console.log("\nAdministrator created successfully!\n");

  console.table(admin);
}

main()
  .catch((error: unknown) => {
    const code =
      typeof error === "object" &&
      error !== null &&
      "code" in error
        ? error.code
        : undefined;

    if (code === "P2002") {
      console.error("An account with this email already exists.");
    } else {
      console.error("Administrator creation failed.");
    }

    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
