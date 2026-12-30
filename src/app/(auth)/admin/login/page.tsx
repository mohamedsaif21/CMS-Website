import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ShieldCheck } from "lucide-react";

import { AdminLoginForm } from "@/components/admin/login-form";
import { getAdminAuthorization } from "@/lib/authorization";

export const metadata: Metadata = {
  title: "Administrator Sign In | Kavis Construction",
  description: "Secure administrator sign-in portal for Kavis Construction.",
  robots: {
    index: false,
    follow: false,
  },
};

function LoginPageFallback() {
  return (
    <main
      className="grid min-h-dvh w-full bg-white lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]"
      aria-busy="true"
      aria-label="Loading administrator sign-in"
    >
      <div className="hidden bg-neutral-950 lg:block" aria-hidden="true" />
      <div className="flex min-h-dvh items-center justify-center bg-white px-6 py-12 sm:px-10">
        <div className="w-full max-w-[380px] space-y-6 motion-safe:animate-pulse">
          <div className="space-y-3">
            <div className="h-4 w-28 rounded bg-neutral-100" />
            <div className="h-8 w-44 rounded bg-neutral-100" />
            <div className="h-4 w-full max-w-[320px] rounded bg-neutral-100" />
          </div>
          <div className="space-y-5 pt-2">
            <div className="space-y-2">
              <div className="h-3.5 w-24 rounded bg-neutral-100" />
              <div className="h-11 w-full rounded-lg bg-neutral-100" />
            </div>
            <div className="space-y-2">
              <div className="h-3.5 w-20 rounded bg-neutral-100" />
              <div className="h-11 w-full rounded-lg bg-neutral-100" />
            </div>
            <div className="h-11 w-full rounded-lg bg-neutral-200/80" />
          </div>
        </div>
      </div>
    </main>
  );
}

async function AdminLoginContent() {
  const authorization = await getAdminAuthorization();

  if (authorization.authorized) {
    redirect("/admin");
  }

  return (
    <main className="grid min-h-dvh w-full bg-white text-neutral-950 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      {/* Left Architectural Panel — Desktop only */}
      <section
        aria-label="Kavis Construction branding"
        className="relative hidden overflow-hidden border-r border-white/10 bg-neutral-950 lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16"
      >
        <Image
          src="/images/admin-login-architecture.jpg"
          alt="Contemporary glass and steel architectural facade photographed from a low angle"
          fill
          preload
          sizes="(min-width: 1280px) 56vw, (min-width: 1024px) 54vw, 0vw"
          className="object-cover object-center saturate-[0.85] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-[1.03] motion-safe:duration-1000"
        />

        {/* Layered dark architectural overlays for refined contrast */}
        <div
          className="pointer-events-none absolute inset-0 bg-neutral-950/35"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-neutral-950/82 via-neutral-950/30 to-neutral-950/92"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-neutral-950/40 via-transparent to-neutral-950/20"
          aria-hidden="true"
        />

        {/* Top Branding Lockup */}
        <div className="relative z-10 flex items-center gap-3 text-white motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2 motion-safe:duration-700">
          <Image
            src="/images/website/logo/company-logo-mark-header.webp"
            alt="KAVI'S Construction and Renovation logo"
            width={225}
            height={186}
            unoptimized
            priority
            className="h-9 w-auto shrink-0 object-contain brightness-110"
          />
          <div className="flex flex-col">
            <span className="text-[0.9375rem] leading-tight font-semibold tracking-[-0.015em] text-white">
              KAVI&apos;S Construction and Renovation
            </span>
            <span className="mt-0.5 text-[0.6875rem] leading-tight font-medium tracking-[0.14em] text-white/75 uppercase">
              Administrator Portal
            </span>
          </div>
        </div>

        {/* Bottom Architectural Statement */}
        <div className="relative z-10 max-w-md space-y-5 text-white motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-3 motion-safe:duration-700 motion-safe:delay-150 motion-safe:fill-mode-both">
          <div className="h-px w-10 bg-white/50" aria-hidden="true" />
          <h2 className="text-[2rem] leading-[1.15] font-medium tracking-[-0.03em] text-balance text-white xl:text-[2.25rem]">
            Built for permanence. Managed with precision.
          </h2>
          <p className="text-sm leading-6 text-white/80">
            Secure internal workspace for managing Kavis Construction projects,
            services, editorial content, and client enquiries.
          </p>
          <div className="pt-4">
            <p className="text-[0.6875rem] font-medium tracking-[0.12em] text-white/60 uppercase">
              Kavis Construction · Authorized Personnel Only
            </p>
          </div>
        </div>
      </section>

      {/* Right Login Form Panel */}
      <section
        aria-labelledby="admin-login-heading"
        className="flex min-h-dvh w-full flex-col items-center justify-center bg-white px-6 py-12 sm:px-10 lg:px-14 xl:px-20"
      >
        <div className="w-full max-w-[380px] motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-500">
          {/* Mobile-only Brand Lockup (photographic panel hidden below lg) */}
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <Image
              src="/images/website/logo/company-logo-mark-header.webp"
              alt="KAVI'S Construction and Renovation logo"
              width={225}
              height={186}
              unoptimized
              className="h-9 w-auto shrink-0 object-contain"
            />
            <div className="flex flex-col">
              <span className="text-[0.9375rem] leading-tight font-semibold tracking-[-0.015em] text-neutral-950">
                KAVI&apos;S Construction and Renovation
              </span>
              <span className="mt-0.5 text-[0.6875rem] leading-tight font-medium tracking-[0.12em] text-neutral-500 uppercase">
                Administrator Portal
              </span>
            </div>
          </div>

          {/* Header */}
          <header className="mb-8 space-y-2.5">
            <div className="inline-flex items-center gap-1.5 text-[0.75rem] font-medium tracking-[0.06em] text-neutral-500 uppercase">
              <ShieldCheck className="size-3.5 text-neutral-700" aria-hidden="true" />
              <span>Restricted access</span>
            </div>
            <h1
              id="admin-login-heading"
              className="text-[1.75rem] leading-tight font-semibold tracking-[-0.03em] text-neutral-950"
            >
              Sign in
            </h1>
            <p className="text-sm leading-6 text-neutral-600">
              Enter your administrator credentials to continue to the workspace.
            </p>
          </header>

          {/* Login Form */}
          <AdminLoginForm />

          {/* Subtle Security Footer Note */}
          <footer className="mt-8 border-t border-neutral-100 pt-5">
            <p className="text-xs leading-5 text-neutral-500">
              Sessions are restricted to active administrators and expire
              automatically for security.
            </p>
          </footer>
        </div>
      </section>
    </main>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<LoginPageFallback />}>
      <AdminLoginContent />
    </Suspense>
  );
}
