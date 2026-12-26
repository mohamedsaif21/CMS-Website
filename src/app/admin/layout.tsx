import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/lib/authorization";

export const metadata: Metadata = {
  title: {
    default: "Dashboard | Kavis Construction Admin",
    template: "%s | Kavis Construction Admin",
  },
  description: "Protected administrator workspace for Kavis Construction.",
  robots: {
    index: false,
    follow: false,
  },
};

function AdminShellFallback() {
  return (
    <div
      className="flex min-h-dvh w-full bg-neutral-50/80"
      aria-busy="true"
      aria-label="Verifying administrator access"
    >
      <div className="hidden h-dvh w-64 shrink-0 border-r border-white/[0.08] bg-neutral-950 lg:block" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-16 items-center justify-between border-b border-neutral-200/80 bg-white px-4 sm:px-6 lg:px-8">
          <div className="h-5 w-28 rounded bg-neutral-100 motion-safe:animate-pulse" />
          <div className="h-9 w-36 rounded-lg bg-neutral-100 motion-safe:animate-pulse" />
        </div>
        <div className="mx-auto w-full max-w-[1360px] space-y-6 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
          <div className="space-y-2.5 motion-safe:animate-pulse">
            <div className="h-8 w-64 rounded bg-neutral-200/70" />
            <div className="h-4 w-80 max-w-full rounded bg-neutral-200/50" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:gap-5">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="h-32 rounded-xl border border-neutral-200/80 bg-white motion-safe:animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

async function ProtectedAdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const admin = await requireAdmin();

  return (
    <AdminShell
      admin={{
        name: admin.name,
        email: admin.email,
      }}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<AdminShellFallback />}>
      <ProtectedAdminLayout>{children}</ProtectedAdminLayout>
    </Suspense>
  );
}
