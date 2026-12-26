import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Briefcase, Plus } from "lucide-react";
import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button";
import { requireAdmin } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Services",
};

function ServicesPageSkeleton() {
  return (
    <div className="space-y-8 motion-safe:animate-pulse" aria-busy="true">
      <div className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="h-3.5 w-32 rounded bg-neutral-200/60" />
          <div className="h-8 w-40 rounded bg-neutral-200/70" />
          <div className="h-4 w-80 max-w-full rounded bg-neutral-200/50" />
        </div>
        <div className="h-10 w-36 rounded-lg bg-neutral-200/70" />
      </div>
      <div className="h-72 rounded-xl border border-neutral-200/80 bg-white" />
    </div>
  );
}

async function ServicesContent() {
  await requireAdmin();

  return (
    <div className="space-y-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400">
      <section
        aria-labelledby="services-heading"
        className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1.5">
          <p className="text-[0.75rem] font-medium tracking-[0.08em] text-neutral-500 uppercase">
            Services Management
          </p>
          <h1
            id="services-heading"
            className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-neutral-950 sm:text-[2rem]"
          >
            Services
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-neutral-600">
            Organize and manage the construction services presented on the Kavis
            Construction website.
          </p>
        </div>

        <Link
          href="/admin/services/new"
          className={cn(
            buttonVariants({ size: "lg" }),
            "h-10 w-fit shrink-0 rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white hover:bg-neutral-800 focus-visible:border-neutral-950 focus-visible:ring-3 focus-visible:ring-neutral-950/20"
          )}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Add Service</span>
        </Link>
      </section>

      <section
        aria-labelledby="services-placeholder-heading"
        className="rounded-xl border border-neutral-200/90 bg-white"
      >
        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <div
            className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
            aria-hidden="true"
          >
            <Briefcase className="size-5" />
          </div>
          <h2
            id="services-placeholder-heading"
            className="text-sm font-semibold tracking-[-0.01em] text-neutral-950"
          >
            Service directory coming soon
          </h2>
          <p className="mt-1.5 max-w-md text-xs leading-5 text-neutral-500">
            Created construction services, publication status, and management
            controls will appear in this workspace once service APIs are
            connected.
          </p>
        </div>
      </section>
    </div>
  );
}

export default function AdminServicesPage() {
  return (
    <Suspense fallback={<ServicesPageSkeleton />}>
      <ServicesContent />
    </Suspense>
  );
}
