import { unstable_rethrow } from "next/navigation";
import { connection, NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/authorization";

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
    unstable_rethrow(error);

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