import "dotenv/config";

// Runtime connectivity check (not a server component context). Do not import
// `server-only` guarded modules directly in this standalone script.
import ImageKit from "@imagekit/nodejs";
import { z } from "zod";

const envSchema = z.object({
  IMAGEKIT_PUBLIC_KEY: z.string().trim().min(1),
  IMAGEKIT_PRIVATE_KEY: z.string().trim().min(1),
  IMAGEKIT_URL_ENDPOINT: z.string().trim().url(),
  IMAGEKIT_ROOT_FOLDER: z
    .string()
    .trim()
    .min(1)
    .refine((v) => v.startsWith("/"), "IMAGEKIT_ROOT_FOLDER must start with '/'")
    .refine((v) => !v.includes(".."), "IMAGEKIT_ROOT_FOLDER must not contain '..'")
    .transform((v) => v.replace(/\/+$/, "") || "/"),
});

const ASSET_ROOT = "/clients/kavis-construction" as const;

type Args = { limit: number };

function parseArgs(argv: string[]): Args {
  let limit = 1;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--limit") {
      const value = Number(argv[i + 1]);
      if (Number.isInteger(value) && value > 0 && value <= 20) {
        limit = value;
        i++;
      } else {
        throw new Error("--limit must be an integer between 1 and 20");
      }
    }
  }
  return { limit };
}

function readEnv(name: keyof z.infer<typeof envSchema>): string | undefined {
  const value = process.env[name];
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const parsed = envSchema.safeParse({
    IMAGEKIT_PUBLIC_KEY: readEnv("IMAGEKIT_PUBLIC_KEY"),
    IMAGEKIT_PRIVATE_KEY: readEnv("IMAGEKIT_PRIVATE_KEY"),
    IMAGEKIT_URL_ENDPOINT: readEnv("IMAGEKIT_URL_ENDPOINT"),
    IMAGEKIT_ROOT_FOLDER: readEnv("IMAGEKIT_ROOT_FOLDER"),
  });
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid ImageKit configuration: ${details}`);
  }
  const env = parsed.data;
  const root = env.IMAGEKIT_ROOT_FOLDER;
  if (root !== ASSET_ROOT && !root.startsWith(`${ASSET_ROOT}/`)) {
    throw new Error(`IMAGEKIT_ROOT_FOLDER must be within "${ASSET_ROOT}"`);
  }

  const client = new ImageKit({ privateKey: env.IMAGEKIT_PRIVATE_KEY });

  console.log("ImageKit connectivity test (read-only)");
  console.log(`- urlEndpoint: ${env.IMAGEKIT_URL_ENDPOINT}`);
  console.log(`- rootFolder: ${root}`);

  // Read-only auth + scoped access check. Lists assets within configured root only.
  const assets = await client.assets.list({
    path: root,
    limit: args.limit,
    type: "all",
  });

  console.log(`- scoped list ok: ${assets.length} item(s) returned`);

  const sample = assets.slice(0, 3).map((item) => {
    if ("fileId" in item && item.fileId) {
      return {
        type: item.type ?? "file",
        fileId: item.fileId,
        name: item.name ?? null,
        filePath: item.filePath ?? null,
      };
    }
    return {
      type: item.type ?? "folder",
      folderPath: (item as { folderPath?: string }).folderPath ?? null,
      name: item.name ?? null,
    };
  });

  if (sample.length > 0) {
    console.log("- sample (metadata only):");
    for (const entry of sample) {
      console.log(`  - ${JSON.stringify(entry)}`);
    }
  }

  console.log("PASS: ImageKit authentication and scoped media access verified.");
}

main().catch((error) => {
  const message =
    error instanceof Error ? error.message : "Unknown connectivity error";
  console.error(`FAIL: ${message}`);
  process.exitCode = 1;
});
