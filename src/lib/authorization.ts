import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { connection, NextResponse } from "next/server";

export async function getAdminAuthorization() {
  // NextAuth may generate cryptographic values before reading request cookies.
  // Defer session processing until an incoming request exists.
  await connection();
  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    return {
      authorized: false,
      status: 401,
      admin: null,
    } as const;
  }

  const admin = await prisma.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      name: true,
      email: true,
      isActive: true,
    },
  });

  if (!admin || !admin.isActive) {
    return {
      authorized: false,
      status: 403,
      admin: null,
    } as const;
  }

  return {
    authorized: true,
    status: 200,
    admin,
  } as const;
}

export async function requireAdmin() {
  const result = await getAdminAuthorization();

  if (!result.authorized) {
    redirect("/admin/login");
  }

  return result.admin;
}

export async function requireApiAdmin() {
  const result = await getAdminAuthorization();

  if (!result.authorized) {
    return {
      admin: null,
      error: NextResponse.json(
        {
          success: false,
          message:
            result.status === 401
              ? "Authentication required"
              : "Access denied",
        },
        {
          status: result.status,
          headers: {
            "Cache-Control": "no-store",
          },
        }
      ),
    } as const;
  }

  return {
    admin: result.admin,
    error: null,
  } as const;
}
