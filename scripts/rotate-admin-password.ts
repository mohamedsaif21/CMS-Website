import "dotenv/config";

import { input, password } from "@inquirer/prompts";
import { z } from "zod";
import { prisma } from "../src/lib/db";
import { hashPassword, verifyPassword } from "../src/lib/password";
import { createAdminSchema } from "../src/validations/auth";

const rotationSchema = z
  .object({
    email: createAdminSchema.shape.email,
    currentPassword: createAdminSchema.shape.password,
    newPassword: createAdminSchema.shape.password,
    confirmNewPassword: z.string(),
  })
  .refine(
    (data) => data.newPassword === data.confirmNewPassword,
    {
      message: "Passwords do not match",
      path: ["confirmNewPassword"],
    }
  )
  .refine(
    (data) => data.currentPassword !== data.newPassword,
    {
      message: "New password must be different from current password",
      path: ["newPassword"],
    }
  );

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Run password rotation only in a controlled local environment");
  }

  console.log("\n========================================");
  console.log(" KAVIS CONSTRUCTION - PASSWORD ROTATION");
  console.log("========================================\n");

  const email = await input({ message: "Administrator email:" });
  const currentPassword = await password({
    message: "Current password:",
    mask: "*",
  });
  const newPassword = await password({
    message: "New password:",
    mask: "*",
  });
  const confirmNewPassword = await password({
    message: "Confirm new password:",
    mask: "*",
  });

  const parsed = rotationSchema.safeParse({
    email,
    currentPassword,
    newPassword,
    confirmNewPassword,
  });

  if (!parsed.success) {
    console.error("\nValidation failed:");
    for (const issue of parsed.error.issues) {
      console.error(`- ${issue.message}`);
    }
    process.exitCode = 1;
    return;
  }

  const data = parsed.data;

  const admin = await prisma.user.findUnique({
    where: { email: data.email },
    select: {
      id: true,
      email: true,
      isActive: true,
      passwordHash: true,
    },
  });

  // Generic failure to avoid account-state disclosure.
  if (!admin || !admin.isActive) {
    console.error("\nUnable to update password for the provided credentials.");
    process.exitCode = 1;
    return;
  }

  const currentPasswordValid = await verifyPassword(
    data.currentPassword,
    admin.passwordHash
  );

  if (!currentPasswordValid) {
    console.error("\nUnable to update password for the provided credentials.");
    process.exitCode = 1;
    return;
  }

  const nextHash = await hashPassword(data.newPassword);

  await prisma.user.update({
    where: { id: admin.id },
    data: { passwordHash: nextHash },
    select: { id: true },
  });

  console.log("\nPassword updated successfully.");
  console.log("Next steps:");
  console.log("- Sign out existing admin sessions by rotating NEXTAUTH_SECRET during controlled maintenance if needed.");
  console.log("- Update your local Bruno .env secret (ADMIN_PASSWORD) with the new password.");
}

main()
  .catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : "Password rotation failed.";
    console.error(`\n${message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });