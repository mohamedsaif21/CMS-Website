import "server-only";

import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";

import { requireApiAdmin } from "@/lib/authorization";
import { uploadRegisteredImage } from "@/lib/media/upload-orchestrator";
import { consumeAdminImageUploadAttempt } from "@/lib/media/upload-rate-limit";
import { handleAdminImageUpload } from "./handler";

export async function POST(request: Request) {
  await connection();

  try {
    return await handleAdminImageUpload(request, {
      requireApiAdmin,
      consumeRateLimit: consumeAdminImageUploadAttempt,
      uploadRegisteredImage,
    });
  } catch (error) {
    unstable_rethrow(error);
    throw error;
  }
}
