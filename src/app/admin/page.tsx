import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Activity,
  BarChart3,
  Briefcase,
  Building2,
  Inbox,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

import { requireAdmin } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Dashboard",
};

interface OverviewMetricCard {
  label: string;
  description: string;
  icon: LucideIcon;
  status: string;
}

const OVERVIEW_CARDS: OverviewMetricCard[] = [
  {
    label: "Enquiries",
    description: "Total incoming client enquiries",
    icon: Inbox,
    status: "Awaiting module setup",
  },
  {
    label: "Services",
    description: "Published construction services",
    icon: Briefcase,
    status: "Awaiting module setup",
  },
  {
    label: "Projects",
    description: "Featured portfolio projects",
    icon: Building2,
    status: "Awaiting module setup",
  },
  {
    label: "Website Visitors",
    description: "Tracked site visits",
    icon: Users,
    status: "Analytics not connected",
  },
];

function DashboardSkeleton() {
  return (
    <div className="space-y-8 motion-safe:animate-pulse" aria-busy="true">
      <div className="space-y-2">
        <div className="h-8 w-64 rounded bg-neutral-200/70" />
        <div className="h-4 w-96 max-w-full rounded bg-neutral-200/50" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 lg:gap-5">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-36 rounded-xl border border-neutral-200/80 bg-white"
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 lg:gap-6">
        <div className="h-80 rounded-xl border border-neutral-200/80 bg-white xl:col-span-7" />
        <div className="h-80 rounded-xl border border-neutral-200/80 bg-white xl:col-span-5" />
      </div>
    </div>
  );
}

function getFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0];
  return first || "Administrator";
}

async function AdminDashboardContent() {
  const admin = await requireAdmin();
  const firstName = getFirstName(admin.name);

  return (
    <div className="space-y-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-400">
      {/* Personalized Welcome Section */}
      <section
        aria-labelledby="dashboard-welcome-heading"
        className="flex flex-col gap-4 border-b border-neutral-200/80 pb-6 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1.5">
          <p className="text-[0.75rem] font-medium tracking-[0.08em] text-neutral-500 uppercase">
            Kavis Construction Workspace
          </p>
          <h1
            id="dashboard-welcome-heading"
            className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-neutral-950 sm:text-[2rem]"
          >
            Welcome back, {firstName}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-neutral-600">
            Signed in as{" "}
            <span className="font-medium text-neutral-900">{admin.email}</span>.
            Overview metrics and recent activity will populate as CMS modules
            are connected.
          </p>
        </div>

        <div className="inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700">
          <ShieldCheck
            className="size-3.5 text-neutral-800"
            aria-hidden="true"
          />
          <span>Active administrator</span>
        </div>
      </section>

      {/* Overview Metric Placeholder Cards */}
      <section aria-labelledby="overview-metrics-heading" className="space-y-4">
        <h2 id="overview-metrics-heading" className="sr-only">
          Workspace overview
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:gap-5 xl:grid-cols-4">
          {OVERVIEW_CARDS.map((card) => {
            const Icon = card.icon;

            return (
              <article
                key={card.label}
                className="flex flex-col justify-between rounded-xl border border-neutral-200/90 bg-white p-5 transition-colors duration-200 hover:border-neutral-300"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h3 className="text-sm font-medium text-neutral-700">
                      {card.label}
                    </h3>
                    <p className="text-xs leading-5 text-neutral-500">
                      {card.description}
                    </p>
                  </div>
                  <div
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-100 bg-neutral-50 text-neutral-700"
                    aria-hidden="true"
                  >
                    <Icon className="size-4" />
                  </div>
                </div>

                <div className="mt-6 flex items-baseline justify-between gap-3 border-t border-neutral-100 pt-4">
                  <span
                    className="text-2xl font-semibold tracking-[-0.03em] text-neutral-950"
                    aria-label="No data available yet"
                  >
                    —
                  </span>
                  <span className="text-[0.6875rem] font-medium text-neutral-500">
                    {card.status}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Secondary Placeholders: Recent Enquiries & Analytics */}
      <section
        aria-label="Recent activity and analytics placeholders"
        className="grid grid-cols-1 gap-5 lg:gap-6 xl:grid-cols-12"
      >
        {/* Recent Enquiries */}
        <article
          aria-labelledby="recent-enquiries-heading"
          className="flex flex-col rounded-xl border border-neutral-200/90 bg-white xl:col-span-7"
        >
          <header className="flex items-center justify-between gap-4 border-b border-neutral-100 px-6 py-4.5">
            <div className="space-y-0.5">
              <h2
                id="recent-enquiries-heading"
                className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
              >
                Recent enquiries
              </h2>
              <p className="text-xs leading-5 text-neutral-500">
                Latest client submissions will appear here once Enquiry
                Management is active.
              </p>
            </div>
            <div
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-neutral-50 text-neutral-600"
              aria-hidden="true"
            >
              <Inbox className="size-4" />
            </div>
          </header>

          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <div
              className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
              aria-hidden="true"
            >
              <Inbox className="size-5" />
            </div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-neutral-950">
              No enquiries recorded yet
            </h3>
            <p className="mt-1.5 max-w-sm text-xs leading-5 text-neutral-500">
              This section is ready to display incoming construction enquiries
              without mock data once the enquiries module is enabled.
            </p>
          </div>
        </article>

        {/* Analytics Overview */}
        <article
          aria-labelledby="analytics-placeholder-heading"
          className="flex flex-col rounded-xl border border-neutral-200/90 bg-white xl:col-span-5"
        >
          <header className="flex items-center justify-between gap-4 border-b border-neutral-100 px-6 py-4.5">
            <div className="space-y-0.5">
              <h2
                id="analytics-placeholder-heading"
                className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-neutral-950"
              >
                Analytics overview
              </h2>
              <p className="text-xs leading-5 text-neutral-500">
                Website traffic and engagement insights placeholder.
              </p>
            </div>
            <div
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-neutral-50 text-neutral-600"
              aria-hidden="true"
            >
              <BarChart3 className="size-4" />
            </div>
          </header>

          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <div
              className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
              aria-hidden="true"
            >
              <Activity className="size-5" />
            </div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-neutral-950">
              Analytics not connected
            </h3>
            <p className="mt-1.5 max-w-xs text-xs leading-5 text-neutral-500">
              Real-time visitor volume and performance trends will appear here
              once website analytics tracking is configured.
            </p>
          </div>
        </article>
      </section>
    </div>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AdminDashboardContent />
    </Suspense>
  );
}
