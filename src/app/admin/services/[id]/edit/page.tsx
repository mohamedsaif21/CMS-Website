import type { Metadata } from "next";
import { Suspense } from "react";

import { ServiceEditClient } from "@/components/admin/service-edit-client";
import { requireAdmin } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Edit Service",
};

interface EditServicePageProps {
  params: Promise<{ id: string }>;
}

function ServiceEditSkeleton() {
  return (
    <div className="space-y-8 motion-safe:animate-pulse" aria-busy="true">
      <div className="space-y-4 border-b border-neutral-200/80 pb-6">
        <div className="h-5 w-32 rounded bg-neutral-200/60" />
        <div className="space-y-2">
          <div className="h-3.5 w-32 rounded bg-neutral-200/60" />
          <div className="h-8 w-44 rounded bg-neutral-200/70" />
          <div className="h-4 w-80 max-w-full rounded bg-neutral-200/50" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <div className="h-72 rounded-xl border border-neutral-200/80 bg-white" />
          <div className="h-80 rounded-xl border border-neutral-200/80 bg-white" />
        </div>
        <div className="space-y-6 xl:col-span-4">
          <div className="h-52 rounded-xl border border-neutral-200/80 bg-white" />
          <div className="h-72 rounded-xl border border-neutral-200/80 bg-white" />
        </div>
      </div>
    </div>
  );
}

async function EditServiceContent({ params }: EditServicePageProps) {
  await requireAdmin();
  const { id } = await params;

  return <ServiceEditClient serviceId={id} />;
}

export default function AdminEditServicePage({
  params,
}: EditServicePageProps) {
  return (
    <Suspense fallback={<ServiceEditSkeleton />}>
      <EditServiceContent params={params} />
    </Suspense>
  );
}
