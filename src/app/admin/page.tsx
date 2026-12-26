import { Suspense } from "react";
import { requireAdmin } from "@/lib/authorization";

async function AdminDashboard() {
  const admin = await requireAdmin();

  return (
    <main className="min-h-screen p-8">
      <h1 className="text-3xl font-bold">
        Kavis Construction Admin
      </h1>

      <p className="mt-4">
        Welcome, {admin.name}
      </p>

      <p>{admin.email}</p>

      <p className="mt-4 text-green-600">
        Administrator access verified.
      </p>
    </main>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<p>Loading dashboard...</p>}>
      <AdminDashboard />
    </Suspense>
  );
}