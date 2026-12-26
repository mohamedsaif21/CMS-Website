
import { z } from "zod";

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .max(254, "Email is too long")
    .email("Please enter a valid email address")
    .toLowerCase(),

  password: z
    .string()
    .min(1, "Password is required")
    .refine(
      (value) => new TextEncoder().encode(value).length <= 72,
      "Password is too long"
    ),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const createAdminSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must contain at least 2 characters")
      .max(100, "Name is too long"),

    email: loginSchema.shape.email,

    password: z
      .string()
      .min(15, "Password must contain at least 15 characters")
      .refine(
        (value) => new TextEncoder().encode(value).length <= 72,
        "Password must not exceed 72 bytes"
      ),

    confirmPassword: z.string(),
  })
  .refine(
    (data) => data.password === data.confirmPassword,
    {
      message: "Passwords do not match",
      path: ["confirmPassword"],
    }
  );

export type CreateAdminInput = z.infer<
  typeof createAdminSchema
>;
