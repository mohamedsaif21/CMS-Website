import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowLeft, PencilLine } from "lucide-react";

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
          <div className="h-4 w-72 max-w-full rounded bg-neutral-200/50" />
        </div>
      </div>
      <div className="h-72 rounded-xl border border-neutral-200/80 bg-white" />
    </div>
  );
}

async function EditServiceContent({ params }: EditServicePageProps) {
  await requireAdmin();
  const { id } = await params;

  return (
    <div className="space-y-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400">
      <section
        aria-labelledby="edit-service-heading"
        className="space-y-4 border-b border-neutral-200/80 pb-6"
      >
        <Link
          href="/admin/services"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-neutral-600 transition-colors duration-150 outline-none hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Services</span>
        </Link>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-[0.75rem] font-medium tracking-[0.08em] text-neutral-500 uppercase">
              Services Management
            </p>
            <h1
              id="edit-service-heading"
              className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-neutral-950 sm:text-[2rem]"
            >
              Edit Service
            </h1>
            <p className="max-w-2xl text-sm leading-6 text-neutral-600">
              Review and update details for the selected Kavis Construction
              service.
            </p>
          </div>

          <span className="inline-flex w-fit max-w-full items-center rounded-lg border border-neutral-200 bg-white px-3 py-1.5 font-mono text-xs break-all text-neutral-600">
            ID: {id}
          </span>
        </div>
      </section>

      <section
        aria-labelledby="edit-service-placeholder-heading"
        className="rounded-xl border border-neutral-200/90 bg-white"
      >
        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <div
            className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
            aria-hidden="true"
          >
            <PencilLine className="size-5" />
          </div>
          <h2
            id="edit-service-placeholder-heading"
            className="text-sm font-semibold tracking-[-0.01em] text-neutral-950"
          >
            Service editing workspace
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-5 text-neutral-500">
            Service retrieval, editing fields, and update actions will be added
            here in an upcoming step.
          </p>
        </div>
      </section>
    </div>
  );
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
