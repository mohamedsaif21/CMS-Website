"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  FileQuestion,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { cn } from "cn";

import { ServiceForm } from "@/components/admin/service-form";
import { Button, buttonVariants } from "@/components/ui/button";
import type {
  AdminService,
  AdminServiceResponse,
  ServiceErrorResponse,
} from "@/lib/services/types";

interface ServiceEditClientProps {
  serviceId: string;
}

type LoadState =
  | { status: "loading" }
  | { status: "loaded"; service: AdminService }
  | { status: "not_found"; message: string }
  | { status: "error"; message: string }
  | { status: "session_expired"; message: string };

function isValidAdminServiceResponse(
  payload: unknown
): payload is AdminServiceResponse {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const candidate = payload as Partial<AdminServiceResponse>;
  return (
    candidate.success === true &&
    Boolean(candidate.data) &&
    typeof candidate.data?.id === "string" &&
    typeof candidate.data?.title === "string" &&
    typeof candidate.data?.slug === "string"
  );
}

function ServiceEditLoadingSkeleton() {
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

export function ServiceEditClient({ serviceId }: ServiceEditClientProps) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [reloadTick, setReloadTick] = useState(0);
  const requestIdRef = useRef(0);
  const redirectingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;

    const loadService = async () => {
      try {
        const response = await fetch(
          `/api/admin/services/${encodeURIComponent(serviceId)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
            credentials: "same-origin",
            signal: controller.signal,
          }
        );

        if (requestId !== requestIdRef.current || controller.signal.aborted) {
          return;
        }

        if (response.status === 401 || response.status === 403) {
          const message =
            response.status === 401
              ? "Your administrator session has expired."
              : "Your administrator account no longer has access.";
          setState({ status: "session_expired", message });

          if (!redirectingRef.current) {
            redirectingRef.current = true;
            window.location.replace("/admin/login");
          }
          return;
        }

        let payload: unknown = null;
        try {
          payload = await response.json();
        } catch {
          setState({
            status: "error",
            message: "Received an invalid response from the server.",
          });
          return;
        }

        if (!response.ok) {
          const errPayload = (payload ?? {}) as Partial<ServiceErrorResponse>;

          if (
            response.status === 404 ||
            errPayload.code === "SERVICE_NOT_FOUND" ||
            (response.status === 400 &&
              Array.isArray(errPayload.errors) &&
              errPayload.errors.some((issue) => issue.path === "id"))
          ) {
            setState({
              status: "not_found",
              message:
                "The requested service could not be found or the link is invalid.",
            });
            return;
          }

          setState({
            status: "error",
            message:
              errPayload.message || "Unable to load this service right now.",
          });
          return;
        }

        if (!isValidAdminServiceResponse(payload)) {
          setState({
            status: "error",
            message: "Received unexpected service data from the server.",
          });
          return;
        }

        setState({ status: "loaded", service: payload.data });
      } catch (error) {
        if (
          controller.signal.aborted ||
          requestId !== requestIdRef.current ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        setState({
          status: "error",
          message: "Unable to reach the server. Please check your connection.",
        });
      }
    };

    void loadService();

    return () => {
      controller.abort();
    };
  }, [serviceId, reloadTick]);

  const handleRetry = () => {
    setState({ status: "loading" });
    setReloadTick((prev) => prev + 1);
  };

  if (state.status === "loading") {
    return <ServiceEditLoadingSkeleton />;
  }

  if (state.status === "session_expired") {
    return (
      <section
        role="alert"
        aria-live="assertive"
        className="rounded-xl border border-amber-200 bg-amber-50/70 p-8 text-center"
      >
        <div
          className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-amber-200 bg-white text-amber-700"
          aria-hidden="true"
        >
          <ShieldAlert className="size-5" />
        </div>
        <h1 className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
          Session expired
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-700">
          {state.message} Redirecting you to the administrator sign-in page…
        </p>
        <Link
          href="/admin/login"
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-5 h-10 rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white hover:bg-neutral-800"
          )}
        >
          Sign in again
        </Link>
      </section>
    );
  }

  if (state.status === "not_found") {
    return (
      <div className="space-y-6">
        <Link
          href="/admin/services"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-neutral-600 transition-colors hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Services</span>
        </Link>

        <section
          role="alert"
          className="rounded-xl border border-neutral-200/90 bg-white px-6 py-20 text-center"
        >
          <div
            className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
            aria-hidden="true"
          >
            <FileQuestion className="size-5" />
          </div>
          <h1 className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
            Service not found
          </h1>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-600">
            {state.message}
          </p>
          <Link
            href="/admin/services"
            className={cn(
              buttonVariants({ size: "lg" }),
              "mt-6 h-10 rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white hover:bg-neutral-800"
            )}
          >
            Return to Services
          </Link>
        </section>
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="space-y-6">
        <Link
          href="/admin/services"
          className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-neutral-600 transition-colors hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Back to Services</span>
        </Link>

        <section
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-red-200 bg-red-50/70 px-6 py-16 text-center"
        >
          <div
            className="mx-auto mb-4 flex size-12 items-center justify-center rounded-xl border border-red-200 bg-white text-red-700"
            aria-hidden="true"
          >
            <AlertCircle className="size-5" />
          </div>
          <h1 className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
            Unable to load service
          </h1>
          <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-700">
            {state.message}
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleRetry}
            className="mt-5 h-10 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </section>
      </div>
    );
  }

  return <ServiceForm mode="edit" initialService={state.service} />;
}
