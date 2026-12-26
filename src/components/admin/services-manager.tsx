"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Loader2,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "cn";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ADMIN_SERVICE_ACTIVE_FILTERS,
  SERVICE_CATEGORIES,
  SERVICE_LIMITS,
  SERVICE_SORT_DIRECTIONS,
  SERVICE_SORT_FIELDS,
  type ServiceCategory,
} from "@/lib/services/constants";
import type {
  AdminService,
  AdminServiceListResponse,
  PaginationMeta,
  ServiceErrorResponse,
} from "@/lib/services/types";

type ActiveFilter = (typeof ADMIN_SERVICE_ACTIVE_FILTERS)[number];
type CategoryFilter = "all" | ServiceCategory;
type SortField = (typeof SERVICE_SORT_FIELDS)[number];
type SortDirection = (typeof SERVICE_SORT_DIRECTIONS)[number];
type SortKey = `${SortField}:${SortDirection}`;

interface SortOption {
  value: SortKey;
  sortBy: SortField;
  sortDir: SortDirection;
  label: string;
}

const SORT_OPTIONS: readonly SortOption[] = [
  {
    value: "sortOrder:asc",
    sortBy: "sortOrder",
    sortDir: "asc",
    label: "Display order (Low–High)",
  },
  {
    value: "sortOrder:desc",
    sortBy: "sortOrder",
    sortDir: "desc",
    label: "Display order (High–Low)",
  },
  {
    value: "title:asc",
    sortBy: "title",
    sortDir: "asc",
    label: "Title (A–Z)",
  },
  {
    value: "title:desc",
    sortBy: "title",
    sortDir: "desc",
    label: "Title (Z–A)",
  },
  {
    value: "createdAt:desc",
    sortBy: "createdAt",
    sortDir: "desc",
    label: "Newest created",
  },
  {
    value: "createdAt:asc",
    sortBy: "createdAt",
    sortDir: "asc",
    label: "Oldest created",
  },
  {
    value: "updatedAt:desc",
    sortBy: "updatedAt",
    sortDir: "desc",
    label: "Recently updated",
  },
  {
    value: "updatedAt:asc",
    sortBy: "updatedAt",
    sortDir: "asc",
    label: "Oldest updated",
  },
];

const SORT_LABELS: Record<SortKey, string> = Object.fromEntries(
  SORT_OPTIONS.map((option) => [option.value, option.label])
) as Record<SortKey, string>;

const STATUS_LABELS: Record<ActiveFilter, string> = {
  all: "All statuses",
  true: "Active",
  false: "Inactive",
};

const PAGE_SIZE_OPTIONS = [10, 20, 30, 50].filter(
  (size) => size <= SERVICE_LIMITS.adminPageSizeMax
);

const DEFAULT_SORT: SortKey = "sortOrder:asc";
const DEFAULT_PAGE_SIZE = SERVICE_LIMITS.defaultPageSize;
const SEARCH_DEBOUNCE_MS = 300;

interface ServiceCounts {
  total: number;
  active: number;
  inactive: number;
}

class SessionExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionExpiredError";
  }
}

function isValidAdminServiceListResponse(
  payload: unknown
): payload is AdminServiceListResponse {
  if (!payload || typeof payload !== "object") {
    return false;
  }

  const candidate = payload as Partial<AdminServiceListResponse>;
  if (candidate.success !== true || !candidate.data) {
    return false;
  }

  const { items, pagination } = candidate.data;
  return (
    Array.isArray(items) &&
    Boolean(pagination) &&
    typeof pagination.page === "number" &&
    typeof pagination.pageSize === "number" &&
    typeof pagination.total === "number" &&
    typeof pagination.totalPages === "number" &&
    typeof pagination.hasNextPage === "boolean" &&
    typeof pagination.hasPreviousPage === "boolean"
  );
}

function getErrorMessage(payload: unknown, fallback: string): string {
  if (payload && typeof payload === "object") {
    const candidate = payload as Partial<ServiceErrorResponse>;
    if (typeof candidate.message === "string" && candidate.message.trim()) {
      return candidate.message;
    }
  }
  return fallback;
}

function isExternalImageUrl(src: string): boolean {
  return src.startsWith("https://");
}

function buildServicesUrl(params: {
  page: number;
  pageSize: number;
  search?: string;
  category?: CategoryFilter;
  isActive: ActiveFilter;
  sortBy: SortField;
  sortDir: SortDirection;
}): string {
  const query = new URLSearchParams();
  query.set("page", String(params.page));
  query.set("pageSize", String(params.pageSize));
  query.set("isActive", params.isActive);
  query.set("sortBy", params.sortBy);
  query.set("sortDir", params.sortDir);

  if (params.category && params.category !== "all") {
    query.set("category", params.category);
  }

  const trimmedSearch = params.search?.trim();
  if (trimmedSearch) {
    query.set("search", trimmedSearch.slice(0, SERVICE_LIMITS.searchMax));
  }

  return `/api/admin/services?${query.toString()}`;
}

async function fetchAdminServicesEndpoint(
  url: string,
  signal: AbortSignal
): Promise<AdminServiceListResponse["data"]> {
  const response = await fetch(url, {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
    credentials: "same-origin",
    signal,
  });

  if (response.status === 401 || response.status === 403) {
    throw new SessionExpiredError(
      response.status === 401
        ? "Your administrator session has expired."
        : "Your administrator account no longer has access."
    );
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    throw new Error("Received an invalid response from the server.");
  }

  if (!response.ok) {
    throw new Error(
      getErrorMessage(payload, "Unable to load services. Please try again.")
    );
  }

  if (!isValidAdminServiceListResponse(payload)) {
    throw new Error("Received unexpected service data from the server.");
  }

  return payload.data;
}

interface ServiceThumbnailProps {
  src: string;
  alt: string;
  failed: boolean;
  onError: () => void;
}

function ServiceThumbnail({
  src,
  alt,
  failed,
  onError,
}: ServiceThumbnailProps) {
  return (
    <div className="relative flex h-10 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-neutral-200/80 bg-neutral-100">
      {failed ? (
        <ImageOff
          className="size-4 text-neutral-400"
          aria-label="Image unavailable"
        />
      ) : (
        <Image
          src={src}
          alt={alt}
          width={56}
          height={40}
          unoptimized={isExternalImageUrl(src)}
          onError={onError}
          className="h-full w-full object-cover"
        />
      )}
    </div>
  );
}

interface ServiceRowActionsProps {
  service: AdminService;
  isBusy: boolean;
  onToggleActive: (service: AdminService) => void;
  onRequestDelete: (service: AdminService) => void;
}

function ServiceRowActions({
  service,
  isBusy,
  onToggleActive,
  onRequestDelete,
}: ServiceRowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={isBusy}
        aria-label={`Actions for ${service.title}`}
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-neutral-500 transition-colors duration-150 outline-none hover:border-neutral-200 hover:bg-neutral-100 hover:text-neutral-950 focus-visible:border-neutral-300 focus-visible:ring-2 focus-visible:ring-neutral-900/15 disabled:pointer-events-none disabled:opacity-60 data-popup-open:border-neutral-200 data-popup-open:bg-neutral-100 data-popup-open:text-neutral-950"
      >
        {isBusy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <MoreHorizontal className="size-4" aria-hidden="true" />
        )}
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={6} className="min-w-52">
        <DropdownMenuLinkItem
          render={<Link href={`/admin/services/${service.id}/edit`} />}
        >
          <Pencil className="size-4 text-neutral-600" aria-hidden="true" />
          <span>Edit service</span>
        </DropdownMenuLinkItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          disabled={isBusy}
          onClick={() => onToggleActive(service)}
        >
          {service.isActive ? (
            <Ban className="size-4 text-neutral-600" aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="size-4 text-emerald-700"
              aria-hidden="true"
            />
          )}
          <span>{service.isActive ? "Deactivate" : "Activate"}</span>
        </DropdownMenuItem>

        <DropdownMenuItem
          variant="destructive"
          disabled={isBusy}
          onClick={() => onRequestDelete(service)}
        >
          <Trash2 className="size-4" aria-hidden="true" />
          <span>Delete</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge variant={isActive ? "success" : "muted"}>
      <span
        className={cn(
          "size-1.5 rounded-full",
          isActive ? "bg-emerald-600" : "bg-neutral-400"
        )}
        aria-hidden="true"
      />
      <span>{isActive ? "Active" : "Inactive"}</span>
    </Badge>
  );
}

function SummaryCardsSkeleton() {
  return (
    <>
      {Array.from({ length: 3 }).map((_, index) => (
        <div
          key={index}
          className="h-[108px] rounded-xl border border-neutral-200/80 bg-white p-5 motion-safe:animate-pulse"
        >
          <div className="h-3.5 w-24 rounded bg-neutral-200/70" />
          <div className="mt-4 h-7 w-14 rounded bg-neutral-200/70" />
        </div>
      ))}
    </>
  );
}

function TableLoadingRows({ rowCount = 5 }: { rowCount?: number }) {
  return (
    <>
      {/* Desktop table skeleton */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Service</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Order</TableHead>
              <TableHead className="text-right">Enquiries</TableHead>
              <TableHead className="w-[68px] text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Array.from({ length: rowCount }).map((_, index) => (
              <TableRow
                key={index}
                className="hover:bg-transparent motion-safe:animate-pulse"
              >
                <TableCell>
                  <div className="flex items-center gap-3.5">
                    <div className="h-10 w-14 shrink-0 rounded-lg bg-neutral-100" />
                    <div className="space-y-2">
                      <div className="h-4 w-44 rounded bg-neutral-100" />
                      <div className="h-3 w-28 rounded bg-neutral-100/80" />
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="h-5 w-28 rounded-full bg-neutral-100" />
                </TableCell>
                <TableCell>
                  <div className="h-5 w-16 rounded-full bg-neutral-100" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="ml-auto h-4 w-8 rounded bg-neutral-100" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="ml-auto h-4 w-8 rounded bg-neutral-100" />
                </TableCell>
                <TableCell className="text-right">
                  <div className="ml-auto size-8 rounded-lg bg-neutral-100" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile card skeleton */}
      <div className="divide-y divide-neutral-100 md:hidden">
        {Array.from({ length: Math.min(rowCount, 4) }).map((_, index) => (
          <div key={index} className="space-y-3 p-4 motion-safe:animate-pulse">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-10 w-14 shrink-0 rounded-lg bg-neutral-100" />
                <div className="space-y-2">
                  <div className="h-4 w-36 rounded bg-neutral-100" />
                  <div className="h-3 w-24 rounded bg-neutral-100/80" />
                </div>
              </div>
              <div className="size-8 rounded-lg bg-neutral-100" />
            </div>
            <div className="flex items-center gap-2">
              <div className="h-5 w-24 rounded-full bg-neutral-100" />
              <div className="h-5 w-16 rounded-full bg-neutral-100" />
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function ServicesManager() {
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [status, setStatus] = useState<ActiveFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [reloadTick, setReloadTick] = useState(0);

  const [services, setServices] = useState<AdminService[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [hasLoadedList, setHasLoadedList] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [counts, setCounts] = useState<ServiceCounts | null>(null);
  const [isLoadingCounts, setIsLoadingCounts] = useState(true);
  const [countsError, setCountsError] = useState<string | null>(null);

  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<
    string | null
  >(null);
  const [failedImages, setFailedImages] = useState<Set<string>>(
    () => new Set()
  );

  const [mutatingServiceId, setMutatingServiceId] = useState<string | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<AdminService | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const listAbortRef = useRef<AbortController | null>(null);
  const listRequestIdRef = useRef(0);
  const countsAbortRef = useRef<AbortController | null>(null);
  const countsRequestIdRef = useRef(0);
  const redirectingRef = useRef(false);
  const mutatingIdsRef = useRef<Set<string>>(new Set());

  const selectedSort =
    SORT_OPTIONS.find((option) => option.value === sortKey) ?? SORT_OPTIONS[0];

  const hasActiveFilters =
    debouncedSearch.trim().length > 0 ||
    category !== "all" ||
    status !== "all" ||
    sortKey !== DEFAULT_SORT;

  const handleSessionExpired = useCallback((message: string) => {
    listAbortRef.current?.abort();
    countsAbortRef.current?.abort();
    setSessionExpiredMessage(message);

    if (!redirectingRef.current) {
      redirectingRef.current = true;
      window.location.replace("/admin/login");
    }
  }, []);

  const markImageFailed = useCallback((src: string) => {
    setFailedImages((prev) => {
      if (prev.has(src)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  }, []);

  // Debounce search input before triggering server-side queries.
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === debouncedSearch) {
      return;
    }

    const timer = window.setTimeout(() => {
      setDebouncedSearch(trimmed);
      setPage(1);
      setIsLoadingList(true);
      setListError(null);
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [searchInput, debouncedSearch]);

  // Fetch accurate unfiltered total, active, and inactive service counts.
  useEffect(() => {
    if (sessionExpiredMessage) {
      return;
    }

    countsAbortRef.current?.abort();
    const controller = new AbortController();
    countsAbortRef.current = controller;
    countsRequestIdRef.current += 1;
    const requestId = countsRequestIdRef.current;

    const loadCounts = async () => {
      try {
        const [allData, activeData, inactiveData] = await Promise.all([
          fetchAdminServicesEndpoint(
            buildServicesUrl({
              page: 1,
              pageSize: 1,
              isActive: "all",
              sortBy: "sortOrder",
              sortDir: "asc",
            }),
            controller.signal
          ),
          fetchAdminServicesEndpoint(
            buildServicesUrl({
              page: 1,
              pageSize: 1,
              isActive: "true",
              sortBy: "sortOrder",
              sortDir: "asc",
            }),
            controller.signal
          ),
          fetchAdminServicesEndpoint(
            buildServicesUrl({
              page: 1,
              pageSize: 1,
              isActive: "false",
              sortBy: "sortOrder",
              sortDir: "asc",
            }),
            controller.signal
          ),
        ]);

        if (requestId !== countsRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        setCounts({
          total: allData.pagination.total,
          active: activeData.pagination.total,
          inactive: inactiveData.pagination.total,
        });
        setCountsError(null);
      } catch (error) {
        if (
          controller.signal.aborted ||
          requestId !== countsRequestIdRef.current ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        if (error instanceof SessionExpiredError) {
          handleSessionExpired(error.message);
          return;
        }

        setCountsError(
          error instanceof Error
            ? error.message
            : "Unable to load service summary counts."
        );
      } finally {
        if (
          requestId === countsRequestIdRef.current &&
          !controller.signal.aborted
        ) {
          setIsLoadingCounts(false);
        }
      }
    };

    void loadCounts();

    return () => {
      controller.abort();
    };
  }, [reloadTick, sessionExpiredMessage, handleSessionExpired]);

  // Fetch paginated, filtered, sorted service list.
  useEffect(() => {
    if (sessionExpiredMessage) {
      return;
    }

    listAbortRef.current?.abort();
    const controller = new AbortController();
    listAbortRef.current = controller;
    listRequestIdRef.current += 1;
    const requestId = listRequestIdRef.current;

    const url = buildServicesUrl({
      page,
      pageSize,
      search: debouncedSearch,
      category,
      isActive: status,
      sortBy: selectedSort.sortBy,
      sortDir: selectedSort.sortDir,
    });

    const loadServices = async () => {
      try {
        const data = await fetchAdminServicesEndpoint(url, controller.signal);

        if (requestId !== listRequestIdRef.current || controller.signal.aborted) {
          return;
        }

        // If the requested page is now past the last page, snap back cleanly.
        if (data.pagination.totalPages > 0 && page > data.pagination.totalPages) {
          setPage(data.pagination.totalPages);
          return;
        }

        setServices(data.items);
        setPagination(data.pagination);
        setListError(null);
        setHasLoadedList(true);
      } catch (error) {
        if (
          controller.signal.aborted ||
          requestId !== listRequestIdRef.current ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }

        if (error instanceof SessionExpiredError) {
          handleSessionExpired(error.message);
          return;
        }

        setListError(
          error instanceof Error
            ? error.message
            : "Unable to load services. Please try again."
        );
        setHasLoadedList(true);
      } finally {
        if (
          requestId === listRequestIdRef.current &&
          !controller.signal.aborted
        ) {
          setIsLoadingList(false);
        }
      }
    };

    void loadServices();

    return () => {
      controller.abort();
    };
  }, [
    page,
    pageSize,
    debouncedSearch,
    category,
    status,
    selectedSort.sortBy,
    selectedSort.sortDir,
    reloadTick,
    sessionExpiredMessage,
    handleSessionExpired,
  ]);

  const handleCategoryChange = (next: CategoryFilter | null) => {
    setCategory(next ?? "all");
    setPage(1);
    setIsLoadingList(true);
    setListError(null);
  };

  const handleStatusChange = (next: ActiveFilter | null) => {
    setStatus(next ?? "all");
    setPage(1);
    setIsLoadingList(true);
    setListError(null);
  };

  const handleSortChange = (next: SortKey | null) => {
    setSortKey(next ?? DEFAULT_SORT);
    setPage(1);
    setIsLoadingList(true);
    setListError(null);
  };

  const handlePageSizeChange = (next: number | null) => {
    if (!next) {
      return;
    }
    setPageSize(next);
    setPage(1);
    setIsLoadingList(true);
    setListError(null);
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage === page || nextPage < 1) {
      return;
    }
    setPage(nextPage);
    setIsLoadingList(true);
    setListError(null);
  };

  const handleClearSearch = () => {
    setSearchInput("");
    if (debouncedSearch !== "") {
      setDebouncedSearch("");
      setPage(1);
      setIsLoadingList(true);
      setListError(null);
    }
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setDebouncedSearch("");
    setCategory("all");
    setStatus("all");
    setSortKey(DEFAULT_SORT);
    setPage(1);
    setIsLoadingList(true);
    setListError(null);
  };

  const handleRetryAll = () => {
    setIsLoadingList(true);
    setIsLoadingCounts(true);
    setListError(null);
    setCountsError(null);
    setReloadTick((prev) => prev + 1);
  };

  const triggerRefreshAfterMutation = useCallback(
    (snapToPreviousPage = false) => {
      if (snapToPreviousPage) {
        setPage((prev) => Math.max(1, prev - 1));
      }
      setIsLoadingList(true);
      setIsLoadingCounts(true);
      setListError(null);
      setCountsError(null);
      setReloadTick((prev) => prev + 1);
    },
    []
  );

  const handleToggleActive = async (service: AdminService) => {
    if (mutatingIdsRef.current.has(service.id)) {
      return;
    }

    const nextIsActive = !service.isActive;
    mutatingIdsRef.current.add(service.id);
    setMutatingServiceId(service.id);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/admin/services/${encodeURIComponent(service.id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          cache: "no-store",
          credentials: "same-origin",
          body: JSON.stringify({ isActive: nextIsActive }),
        }
      );

      if (response.status === 401 || response.status === 403) {
        handleSessionExpired(
          response.status === 401
            ? "Your administrator session has expired."
            : "Your administrator account no longer has access."
        );
        return;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        setFeedback({
          type: "error",
          message: "Received an invalid response while updating service status.",
        });
        return;
      }

      if (!response.ok) {
        const errPayload = (payload ?? {}) as Partial<ServiceErrorResponse>;

        if (response.status === 404 || errPayload.code === "SERVICE_NOT_FOUND") {
          setFeedback({
            type: "error",
            message: `“${service.title}” could not be found. It may have already been deleted.`,
          });
          triggerRefreshAfterMutation(services.length === 1 && page > 1);
          return;
        }

        if (response.status === 409) {
          setFeedback({
            type: "error",
            message:
              errPayload.message ||
              `Could not update “${service.title}” due to a conflict.`,
          });
          return;
        }

        setFeedback({
          type: "error",
          message:
            errPayload.message ||
            `Unable to update “${service.title}”. Please try again.`,
        });
        return;
      }

      setFeedback({
        type: "success",
        message: nextIsActive
          ? `“${service.title}” is now active and visible on the website.`
          : `“${service.title}” has been deactivated and hidden from the website.`,
      });

      const willEmptyFilteredPage =
        services.length === 1 &&
        page > 1 &&
        status !== "all" &&
        ((status === "true" && !nextIsActive) ||
          (status === "false" && nextIsActive));

      triggerRefreshAfterMutation(willEmptyFilteredPage);
    } catch {
      setFeedback({
        type: "error",
        message:
          "Unable to reach the server right now. Please check your connection and try again.",
      });
    } finally {
      mutatingIdsRef.current.delete(service.id);
      setMutatingServiceId((current) =>
        current === service.id ? null : current
      );
    }
  };

  const handleRequestDelete = (service: AdminService) => {
    setDeleteError(null);
    setDeleteTarget(service);
  };

  const handleDeleteDialogOpenChange = (open: boolean) => {
    if (!open && !isDeleting) {
      setDeleteTarget(null);
      setDeleteError(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) {
      return;
    }

    const target = deleteTarget;
    if (mutatingIdsRef.current.has(target.id)) {
      return;
    }

    mutatingIdsRef.current.add(target.id);
    setMutatingServiceId(target.id);
    setIsDeleting(true);
    setDeleteError(null);
    setFeedback(null);

    try {
      const response = await fetch(
        `/api/admin/services/${encodeURIComponent(target.id)}`,
        {
          method: "DELETE",
          headers: { Accept: "application/json" },
          cache: "no-store",
          credentials: "same-origin",
        }
      );

      if (response.status === 401 || response.status === 403) {
        setDeleteTarget(null);
        handleSessionExpired(
          response.status === 401
            ? "Your administrator session has expired."
            : "Your administrator account no longer has access."
        );
        return;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        setDeleteError(
          "Received an invalid response from the server. Please try again."
        );
        return;
      }

      if (!response.ok) {
        const errPayload = (payload ?? {}) as Partial<ServiceErrorResponse>;

        if (
          response.status === 409 &&
          errPayload.code === "SERVICE_HAS_ENQUIRIES"
        ) {
          setDeleteError(
            "This service cannot be permanently deleted because it has linked enquiries. Deactivate it instead to hide it from the website."
          );
          return;
        }

        if (response.status === 409) {
          setDeleteError(
            errPayload.message ||
              "This service could not be deleted due to a conflict."
          );
          return;
        }

        if (response.status === 404 || errPayload.code === "SERVICE_NOT_FOUND") {
          setDeleteTarget(null);
          setDeleteError(null);
          setFeedback({
            type: "error",
            message: `“${target.title}” was already deleted or could not be found.`,
          });
          triggerRefreshAfterMutation(services.length === 1 && page > 1);
          return;
        }

        setDeleteError(
          errPayload.message ||
            "Unable to delete this service. Please try again."
        );
        return;
      }

      const deletedLastItemOnPage = services.length === 1 && page > 1;
      setDeleteTarget(null);
      setDeleteError(null);
      setFeedback({
        type: "success",
        message: `“${target.title}” has been permanently deleted.`,
      });
      triggerRefreshAfterMutation(deletedLastItemOnPage);
    } catch {
      setDeleteError(
        "Unable to reach the server right now. Please check your connection and try again."
      );
    } finally {
      mutatingIdsRef.current.delete(target.id);
      setMutatingServiceId((current) =>
        current === target.id ? null : current
      );
      setIsDeleting(false);
    }
  };

  const handleDeactivateFromDialog = async () => {
    if (!deleteTarget || !deleteTarget.isActive) {
      return;
    }

    const target = deleteTarget;
    setDeleteTarget(null);
    setDeleteError(null);
    await handleToggleActive(target);
  };

  const rangeStart =
    pagination && pagination.total > 0
      ? (pagination.page - 1) * pagination.pageSize + 1
      : 0;
  const rangeEnd =
    pagination && pagination.total > 0
      ? Math.min(pagination.page * pagination.pageSize, pagination.total)
      : 0;

  if (sessionExpiredMessage) {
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
        <h2 className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
          Session expired
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm leading-6 text-neutral-700">
          {sessionExpiredMessage} Redirecting you to the administrator sign-in
          page…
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

  return (
    <div className="space-y-6">
      {/* Action Feedback Banner */}
      {feedback ? (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          aria-live={feedback.type === "error" ? "assertive" : "polite"}
          className={cn(
            "flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
            feedback.type === "success"
              ? "border-emerald-200 bg-emerald-50/85 text-emerald-900"
              : "border-red-200 bg-red-50/85 text-red-900"
          )}
        >
          <div className="flex items-start gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2
                className="mt-0.5 size-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
            ) : (
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-red-700"
                aria-hidden="true"
              />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className={cn(
              "flex size-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:outline-none",
              feedback.type === "success"
                ? "text-emerald-700 hover:bg-emerald-100 focus-visible:ring-emerald-600/30"
                : "text-red-700 hover:bg-red-100 focus-visible:ring-red-600/30"
            )}
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Unfiltered Accurate Summary Counts */}
      <section aria-labelledby="services-summary-heading" className="space-y-2">
        <h2 id="services-summary-heading" className="sr-only">
          Service counts summary
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 lg:gap-5">
          {isLoadingCounts && !counts ? (
            <SummaryCardsSkeleton />
          ) : (
            <>
              <article className="rounded-xl border border-neutral-200/90 bg-white p-5 transition-colors duration-150 hover:border-neutral-300">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium tracking-[0.04em] text-neutral-500 uppercase">
                    Total Services
                  </p>
                  <Briefcase
                    className="size-4 text-neutral-400"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-neutral-950 tabular-nums">
                  {counts ? counts.total : "—"}
                </p>
              </article>

              <article className="rounded-xl border border-neutral-200/90 bg-white p-5 transition-colors duration-150 hover:border-neutral-300">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium tracking-[0.04em] text-neutral-500 uppercase">
                    Active
                  </p>
                  <CheckCircle2
                    className="size-4 text-emerald-600"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-neutral-950 tabular-nums">
                  {counts ? counts.active : "—"}
                </p>
              </article>

              <article className="rounded-xl border border-neutral-200/90 bg-white p-5 transition-colors duration-150 hover:border-neutral-300">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium tracking-[0.04em] text-neutral-500 uppercase">
                    Inactive
                  </p>
                  <Ban className="size-4 text-neutral-400" aria-hidden="true" />
                </div>
                <p className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-neutral-950 tabular-nums">
                  {counts ? counts.inactive : "—"}
                </p>
              </article>
            </>
          )}
        </div>

        {countsError ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200/80 bg-red-50/70 px-3.5 py-2 text-xs text-red-800"
          >
            <span>Could not refresh service summary counts: {countsError}</span>
            <button
              type="button"
              onClick={handleRetryAll}
              className="font-medium underline underline-offset-2 hover:text-red-950"
            >
              Retry
            </button>
          </div>
        ) : null}
      </section>

      {/* Main Directory Card: Filters + Table + Pagination */}
      <section
        aria-label="Services directory"
        className="overflow-hidden rounded-xl border border-neutral-200/90 bg-white"
      >
        {/* Filter & Sort Toolbar */}
        <div className="space-y-3 border-b border-neutral-200/80 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                maxLength={SERVICE_LIMITS.searchMax}
                placeholder="Search by title, slug, category, or description…"
                aria-label="Search services"
                className="h-10 border-neutral-200 bg-white pr-9 pl-9 text-sm text-neutral-950 placeholder:text-neutral-400 hover:border-neutral-300 focus-visible:border-neutral-900 focus-visible:ring-neutral-900/10 [&::-webkit-search-cancel-button]:hidden"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-800 focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            {/* Filter & Sort Controls */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:flex lg:shrink-0 lg:items-center">
              <div className="lg:w-48">
                <Select
                  value={category}
                  onValueChange={(value) =>
                    handleCategoryChange(value as CategoryFilter | null)
                  }
                >
                  <SelectTrigger aria-label="Filter by category">
                    <SelectValue>
                      {(value: CategoryFilter) =>
                        value === "all" ? "All categories" : value
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All categories</SelectItem>
                    {SERVICE_CATEGORIES.map((item) => (
                      <SelectItem key={item} value={item}>
                        {item}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="lg:w-36">
                <Select
                  value={status}
                  onValueChange={(value) =>
                    handleStatusChange(value as ActiveFilter | null)
                  }
                >
                  <SelectTrigger aria-label="Filter by status">
                    <SelectValue>
                      {(value: ActiveFilter) =>
                        STATUS_LABELS[value] ?? "All statuses"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ADMIN_SERVICE_ACTIVE_FILTERS.map((filterValue) => (
                      <SelectItem key={filterValue} value={filterValue}>
                        {STATUS_LABELS[filterValue]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="lg:w-52">
                <Select
                  value={sortKey}
                  onValueChange={(value) =>
                    handleSortChange(value as SortKey | null)
                  }
                >
                  <SelectTrigger aria-label="Sort services">
                    <SelectValue>
                      {(value: SortKey) =>
                        SORT_LABELS[value] ?? SORT_LABELS[DEFAULT_SORT]
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent align="end">
                    {SORT_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Active Toolbar Meta / Clear / Refresh */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
            <div className="flex flex-wrap items-center gap-3">
              {isLoadingList && hasLoadedList ? (
                <span className="inline-flex items-center gap-1.5 font-medium text-neutral-700">
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  Updating results…
                </span>
              ) : pagination ? (
                <span className="tabular-nums">
                  {pagination.total === 0
                    ? "0 matching services"
                    : `Showing ${rangeStart}–${rangeEnd} of ${pagination.total} ${pagination.total === 1 ? "service" : "services"}`}
                </span>
              ) : (
                <span>Loading services…</span>
              )}

              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
                >
                  <X className="size-3" aria-hidden="true" />
                  Clear filters
                </button>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleRetryAll}
              disabled={isLoadingList && isLoadingCounts}
              aria-label="Refresh services"
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  "size-3.5",
                  isLoadingList || isLoadingCounts ? "animate-spin" : ""
                )}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Content Body */}
        {!hasLoadedList && isLoadingList ? (
          <TableLoadingRows />
        ) : listError ? (
          <div
            role="alert"
            aria-live="assertive"
            className="flex flex-col items-center justify-center px-6 py-16 text-center"
          >
            <div
              className="mb-4 flex size-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-700"
              aria-hidden="true"
            >
              <AlertCircle className="size-5" />
            </div>
            <h3 className="text-sm font-semibold tracking-[-0.01em] text-neutral-950">
              Unable to load services
            </h3>
            <p className="mt-1.5 max-w-md text-xs leading-5 text-neutral-600">
              {listError}
            </p>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleRetryAll}
              className="mt-5 h-9 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Retry</span>
            </Button>
          </div>
        ) : services.length === 0 ? (
          hasActiveFilters ? (
            <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
              <div
                className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
                aria-hidden="true"
              >
                <SearchX className="size-5" />
              </div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-neutral-950">
                No matching services
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-5 text-neutral-500">
                No services match your current search, category, or status
                filters. Adjust your filters or clear them to view all records.
              </p>
              <Button
                type="button"
                variant="outline"
                size="lg"
                onClick={handleClearFilters}
                className="mt-5 h-9 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
              <div
                className="mb-4 flex size-12 items-center justify-center rounded-xl border border-neutral-200/80 bg-neutral-50 text-neutral-500"
                aria-hidden="true"
              >
                <Briefcase className="size-5" />
              </div>
              <h3 className="text-sm font-semibold tracking-[-0.01em] text-neutral-950">
                No services created yet
              </h3>
              <p className="mt-1.5 max-w-sm text-xs leading-5 text-neutral-500">
                Get started by adding your first construction service to build
                out the Kavis Construction catalog.
              </p>
              <Link
                href="/admin/services/new"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "mt-5 h-10 rounded-lg bg-neutral-950 px-4 text-sm font-medium text-white hover:bg-neutral-800 focus-visible:border-neutral-950 focus-visible:ring-3 focus-visible:ring-neutral-950/20"
                )}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Add Service</span>
              </Link>
            </div>
          )
        ) : (
          <div
            aria-busy={isLoadingList}
            className={cn(
              "transition-opacity duration-200",
              isLoadingList ? "pointer-events-none opacity-60" : "opacity-100"
            )}
          >
            {/* Desktop Table */}
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-neutral-50/70 hover:bg-neutral-50/70">
                    <TableHead>Service</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Order</TableHead>
                    <TableHead className="text-right">Enquiries</TableHead>
                    <TableHead className="w-[68px] text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {services.map((service) => (
                    <TableRow key={service.id}>
                      <TableCell className="min-w-[260px]">
                        <div className="flex items-center gap-3.5">
                          <ServiceThumbnail
                            src={service.image.src}
                            alt={service.image.alt}
                            failed={failedImages.has(service.image.src)}
                            onError={() => markImageFailed(service.image.src)}
                          />
                          <div className="min-w-0">
                            <Link
                              href={`/admin/services/${service.id}/edit`}
                              className="block truncate font-medium text-neutral-950 transition-colors hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
                            >
                              {service.title}
                            </Link>
                            <p className="truncate font-mono text-[0.6875rem] text-neutral-500">
                              /{service.slug}
                            </p>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge variant="outline">{service.category}</Badge>
                      </TableCell>

                      <TableCell>
                        <StatusBadge isActive={service.isActive} />
                      </TableCell>

                      <TableCell className="text-right font-medium text-neutral-700 tabular-nums">
                        {service.sortOrder}
                      </TableCell>

                      <TableCell className="text-right font-medium text-neutral-700 tabular-nums">
                        {service.enquiryCount}
                      </TableCell>

                      <TableCell className="text-right">
                        <ServiceRowActions
                          service={service}
                          isBusy={mutatingServiceId === service.id}
                          onToggleActive={(item) => {
                            void handleToggleActive(item);
                          }}
                          onRequestDelete={handleRequestDelete}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Mobile Card List */}
            <ul
              className="divide-y divide-neutral-100 md:hidden"
              aria-label="Services list"
            >
              {services.map((service) => (
                <li key={service.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <ServiceThumbnail
                        src={service.image.src}
                        alt={service.image.alt}
                        failed={failedImages.has(service.image.src)}
                        onError={() => markImageFailed(service.image.src)}
                      />
                      <div className="min-w-0">
                        <Link
                          href={`/admin/services/${service.id}/edit`}
                          className="block truncate text-sm font-medium text-neutral-950 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-neutral-900/20 focus-visible:outline-none"
                        >
                          {service.title}
                        </Link>
                        <p className="truncate font-mono text-[0.6875rem] text-neutral-500">
                          /{service.slug}
                        </p>
                      </div>
                    </div>

                    <ServiceRowActions
                      service={service}
                      isBusy={mutatingServiceId === service.id}
                      onToggleActive={(item) => {
                        void handleToggleActive(item);
                      }}
                      onRequestDelete={handleRequestDelete}
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{service.category}</Badge>
                    <StatusBadge isActive={service.isActive} />
                  </div>

                  <div className="flex items-center gap-5 border-t border-neutral-100 pt-2.5 text-xs text-neutral-600 tabular-nums">
                    <span>
                      Order:{" "}
                      <strong className="font-semibold text-neutral-900">
                        {service.sortOrder}
                      </strong>
                    </span>
                    <span>
                      Enquiries:{" "}
                      <strong className="font-semibold text-neutral-900">
                        {service.enquiryCount}
                      </strong>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Pagination Footer */}
        {pagination && pagination.total > 0 && !listError ? (
          <div className="flex flex-col gap-3 border-t border-neutral-200/80 bg-neutral-50/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-2.5 text-xs text-neutral-600">
              <span className="whitespace-nowrap">Rows per page</span>
              <div className="w-20">
                <Select
                  value={pageSize}
                  onValueChange={(value) =>
                    handlePageSizeChange(
                      typeof value === "number" ? value : Number(value)
                    )
                  }
                >
                  <SelectTrigger
                    aria-label="Rows per page"
                    className="h-8 rounded-md px-2.5 text-xs"
                  >
                    <SelectValue>
                      {(value: number) => String(value)}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent side="top" align="start">
                    {PAGE_SIZE_OPTIONS.map((sizeOption) => (
                      <SelectItem key={sizeOption} value={sizeOption}>
                        {sizeOption}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 sm:justify-end">
              <span className="text-xs font-medium text-neutral-600 tabular-nums">
                Page {pagination.page} of {Math.max(pagination.totalPages, 1)}
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!pagination.hasPreviousPage || isLoadingList}
                  onClick={() => handlePageChange(pagination.page - 1)}
                  aria-label="Previous page"
                  className="h-8 rounded-md border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  <ChevronLeft className="size-3.5" aria-hidden="true" />
                  <span>Previous</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!pagination.hasNextPage || isLoadingList}
                  onClick={() => handlePageChange(pagination.page + 1)}
                  aria-label="Next page"
                  className="h-8 rounded-md border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50"
                >
                  <span>Next</span>
                  <ChevronRight className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        ) : null}
      </section>

      {/* Delete Confirmation Dialog */}
      <Dialog.Root
        open={Boolean(deleteTarget)}
        onOpenChange={handleDeleteDialogOpenChange}
        disablePointerDismissal={isDeleting}
      >
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-neutral-950/50 backdrop-blur-[2px] transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0" />
          <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 w-[min(29rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl outline-none transition-[opacity,transform] duration-150 data-starting-style:opacity-0 data-starting-style:scale-95 data-ending-style:opacity-0 data-ending-style:scale-95">
            <div className="flex items-start gap-3.5">
              <div
                className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-700"
                aria-hidden="true"
              >
                <Trash2 className="size-4" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Dialog.Title className="text-base font-semibold tracking-[-0.015em] text-neutral-950">
                  Delete service?
                </Dialog.Title>
                <Dialog.Description className="text-sm leading-6 text-neutral-600">
                  {deleteTarget ? (
                    <>
                      You are about to permanently delete{" "}
                      <span className="font-medium text-neutral-950">
                        {deleteTarget.title}
                      </span>
                      . Services with linked enquiries cannot be permanently
                      deleted and should be deactivated instead.
                    </>
                  ) : null}
                </Dialog.Description>
              </div>
            </div>

            {deleteTarget && deleteTarget.enquiryCount > 0 ? (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3.5 py-3 text-xs leading-5 text-amber-900">
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <span>
                  This service currently has{" "}
                  <strong className="font-semibold">
                    {deleteTarget.enquiryCount}{" "}
                    {deleteTarget.enquiryCount === 1 ? "enquiry" : "enquiries"}
                  </strong>{" "}
                  linked to it. Permanent deletion will be rejected to preserve
                  enquiry history.
                </span>
              </div>
            ) : null}

            {deleteError ? (
              <div
                role="alert"
                aria-live="assertive"
                className="mt-4 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-xs leading-5 text-red-800"
              >
                <AlertCircle
                  className="mt-0.5 size-4 shrink-0 text-red-700"
                  aria-hidden="true"
                />
                <span>{deleteError}</span>
              </div>
            ) : null}

            <div className="mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:items-center sm:justify-end">
              <Dialog.Close
                disabled={isDeleting}
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "h-9 rounded-lg border-neutral-200 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
                )}
              >
                Cancel
              </Dialog.Close>

              {deleteTarget &&
              deleteTarget.isActive &&
              (deleteTarget.enquiryCount > 0 || deleteError) ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  disabled={isDeleting}
                  onClick={() => {
                    void handleDeactivateFromDialog();
                  }}
                  className="h-9 rounded-lg border-neutral-300 bg-white px-4 text-sm font-medium text-neutral-900 hover:bg-neutral-50"
                >
                  <Ban className="size-3.5" aria-hidden="true" />
                  <span>Deactivate instead</span>
                </Button>
              ) : null}

              <Button
                type="button"
                size="lg"
                disabled={isDeleting}
                onClick={() => {
                  void handleConfirmDelete();
                }}
                className="h-9 rounded-lg bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 focus-visible:border-red-600 focus-visible:ring-3 focus-visible:ring-red-600/20 disabled:opacity-75"
              >
                {isDeleting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Deleting…</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>Delete permanently</span>
                  </>
                )}
              </Button>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
