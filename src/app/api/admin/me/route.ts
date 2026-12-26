import { connection, NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/authorization";

const FRAMEWORK_CONTROL_FLOW_DIGESTS = new Set([
  "HANGING_PROMISE_REJECTION",
  "DYNAMIC_SERVER_USAGE",
  "NEXT_PRERENDER_INTERRUPTED",
  "NEXT_REDIRECT",
  "NEXT_NOT_FOUND",
  "NEXT_HTTP_ERROR_FALLBACK",
  "CLIENT_HOOK_DYNAMIC",
]);

function isFrameworkControlFlowError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) {
    return false;
  }

  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && FRAMEWORK_CONTROL_FLOW_DIGESTS.has(digest);
}

export async function GET() {
  await connection();

  try {
    const { admin, error } = await requireApiAdmin();

    if (error) {
      return error;
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: admin.id,
          name: admin.name,
          email: admin.email,
          isActive: admin.isActive,
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    if (isFrameworkControlFlowError(error)) {
      throw error;
    }

    console.error("Admin profile request failed:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }
}