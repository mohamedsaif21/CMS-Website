import { z } from "zod";

const imageKitEnvSchema = z.object({
  IMAGEKIT_PUBLIC_KEY: z.string().trim().min(1, "IMAGEKIT_PUBLIC_KEY is required"),
  IMAGEKIT_PRIVATE_KEY: z.string().trim().min(1, "IMAGEKIT_PRIVATE_KEY is required"),
  IMAGEKIT_URL_ENDPOINT: z
    .string()
    .trim()
    .url("IMAGEKIT_URL_ENDPOINT must be a valid URL"),
  IMAGEKIT_ROOT_FOLDER: z
    .string()
    .trim()
    .min(1, "IMAGEKIT_ROOT_FOLDER is required")
    .refine((value) => value.startsWith("/"), {
      message: "IMAGEKIT_ROOT_FOLDER must start with '/'",
    })
    .refine((value) => !value.includes(".."), {
      message: "IMAGEKIT_ROOT_FOLDER must not contain '..'",
    })
    .transform((value) => value.replace(/\/+$/, "") || "/"),
});

export type ImageKitEnv = z.infer<typeof imageKitEnvSchema>;

let cachedEnv: ImageKitEnv | null = null;

function readEnv(name: keyof ImageKitEnv): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function getImageKitEnv(): ImageKitEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = imageKitEnvSchema.safeParse({
    IMAGEKIT_PUBLIC_KEY: readEnv("IMAGEKIT_PUBLIC_KEY"),
    IMAGEKIT_PRIVATE_KEY: readEnv("IMAGEKIT_PRIVATE_KEY"),
    IMAGEKIT_URL_ENDPOINT: readEnv("IMAGEKIT_URL_ENDPOINT"),
    IMAGEKIT_ROOT_FOLDER: readEnv("IMAGEKIT_ROOT_FOLDER"),
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid ImageKit configuration: ${details}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getImageKitPublicEnv(): Pick<
  ImageKitEnv,
  "IMAGEKIT_PUBLIC_KEY" | "IMAGEKIT_URL_ENDPOINT" | "IMAGEKIT_ROOT_FOLDER"
> {
  const env = getImageKitEnv();
  return {
    IMAGEKIT_PUBLIC_KEY: env.IMAGEKIT_PUBLIC_KEY,
    IMAGEKIT_URL_ENDPOINT: env.IMAGEKIT_URL_ENDPOINT,
    IMAGEKIT_ROOT_FOLDER: env.IMAGEKIT_ROOT_FOLDER,
  };
}

export function resetImageKitEnvCache(): void {
  cachedEnv = null;
}
