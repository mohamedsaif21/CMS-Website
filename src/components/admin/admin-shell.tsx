"use client";

import { useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { Dialog } from "@base-ui/react/dialog";
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  X,
} from "lucide-react";
import { cn } from "cn";

import {
  ADMIN_NAV_GROUPS,
  getAdminPageTitle,
  type AdminNavItem,
} from "@/components/admin/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface AdminProfile {
  name: string;
  email: string;
}

interface AdminShellProps {
  admin: AdminProfile;
  children: ReactNode;
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (parts.length === 0) {
    return "A";
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

function isNavItemActive(item: AdminNavItem, pathname: string): boolean {
  if (item.href === "/admin") {
    return pathname === "/admin";
  }

  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

interface SidebarNavContentProps {
  pathname: string;
  collapsed: boolean;
  onNavigate?: () => void;
}

function SidebarNavContent({
  pathname,
  collapsed,
  onNavigate,
}: SidebarNavContentProps) {
  return (
    <nav
      aria-label="Administrator navigation"
      className="admin-sidebar-scroll flex-1 overflow-x-hidden overflow-y-auto px-3 py-3"
    >
      <div className="space-y-4">
        {ADMIN_NAV_GROUPS.map((group, groupIndex) => (
          <div key={group.label} className="space-y-0.5">
            {collapsed ? (
              groupIndex > 0 ? (
                <div
                  className="mx-auto mb-2.5 h-px w-6 bg-white/10"
                  aria-hidden="true"
                />
              ) : null
            ) : (
              <p className="px-2.5 pb-1 text-[0.6875rem] font-medium tracking-[0.1em] text-neutral-400 uppercase">
                {group.label}
              </p>
            )}

            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = item.available && isNavItemActive(item, pathname);

                if (item.available) {
                  const linkNode = (
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      aria-label={collapsed ? item.label : undefined}
                      className={cn(
                        "group relative flex h-9 items-center rounded-lg text-sm font-medium transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-white/40",
                        collapsed ? "justify-center px-0" : "gap-3 px-2.5",
                        active
                          ? "bg-white/[0.11] text-white shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
                          : "text-neutral-300 hover:bg-white/[0.06] hover:text-white"
                      )}
                    >
                      {active && !collapsed ? (
                        <span
                          className="absolute left-0 h-4 w-[2px] rounded-full bg-white"
                          aria-hidden="true"
                        />
                      ) : null}
                      <Icon
                        className={cn(
                          "size-[1.125rem] shrink-0 transition-colors duration-150",
                          active
                            ? "text-white"
                            : "text-neutral-400 group-hover:text-white"
                        )}
                        aria-hidden="true"
                      />
                      {collapsed ? null : (
                        <span className="truncate">{item.label}</span>
                      )}
                    </Link>
                  );

                  return (
                    <li key={item.href}>
                      {collapsed ? (
                        <Tooltip>
                          <TooltipTrigger render={linkNode} />
                          <TooltipContent>{item.label}</TooltipContent>
                        </Tooltip>
                      ) : (
                        linkNode
                      )}
                    </li>
                  );
                }

                const disabledNode = (
                  <span
                    role="link"
                    aria-disabled="true"
                    tabIndex={collapsed ? 0 : -1}
                    aria-label={
                      collapsed ? `${item.label} (Coming soon)` : undefined
                    }
                    className={cn(
                      "flex h-9 cursor-not-allowed items-center rounded-lg text-sm font-medium text-neutral-400/80 select-none outline-none focus-visible:ring-2 focus-visible:ring-white/25",
                      collapsed
                        ? "justify-center px-0"
                        : "justify-between gap-2 px-2.5"
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <Icon
                        className="size-[1.125rem] shrink-0 text-neutral-500"
                        aria-hidden="true"
                      />
                      {collapsed ? null : (
                        <span className="truncate">{item.label}</span>
                      )}
                    </span>
                    {collapsed ? null : (
                      <span className="shrink-0 rounded bg-white/[0.06] px-1.5 py-0.5 text-[0.625rem] font-medium tracking-[0.04em] text-neutral-400 uppercase">
                        Soon
                      </span>
                    )}
                  </span>
                );

                return (
                  <li key={item.href}>
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger render={disabledNode} />
                        <TooltipContent>
                          {item.label} · Coming soon
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      disabledNode
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}

export function AdminShell({ admin, children }: AdminShellProps) {
  const pathname = usePathname();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const isSigningOutRef = useRef(false);

  const pageTitle = getAdminPageTitle(pathname);
  const initials = getInitials(admin.name);

  const handleSignOut = async () => {
    if (isSigningOutRef.current) {
      return;
    }

    isSigningOutRef.current = true;
    setIsSigningOut(true);
    setSignOutError(null);

    try {
      await signOut({
        redirect: false,
        callbackUrl: "/admin/login",
      });

      window.location.replace("/admin/login");
    } catch {
      setSignOutError("Unable to sign out right now. Please try again.");
      setIsSigningOut(false);
      isSigningOutRef.current = false;
    }
  };

  return (
    <TooltipProvider delay={180}>
      <div
        data-admin-shell=""
        className="flex min-h-dvh w-full bg-neutral-50/80 text-neutral-950"
      >
        {/* Desktop Collapsible Dark Sidebar */}
        <aside
          id="admin-desktop-sidebar"
          aria-label="Workspace sidebar"
          className={cn(
            "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-white/[0.08] bg-neutral-950 text-white transition-[width] duration-250 ease-out lg:flex",
            sidebarCollapsed ? "w-[72px]" : "w-64"
          )}
        >
          {/* Sidebar Brand Lockup */}
          <Link
            href="/admin"
            aria-label="KAVI'S Construction and Renovation – Admin Dashboard"
            className={cn(
              "flex h-16 shrink-0 items-center border-b border-white/[0.08] outline-none transition-opacity duration-150 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/30",
              sidebarCollapsed ? "justify-center px-3" : "gap-2.5 px-4"
            )}
          >
            <Image
              src="/images/website/logo/company-logo-mark-header.webp"
              alt="KAVI'S Construction and Renovation logo"
              width={225}
              height={186}
              unoptimized
              priority
              className="h-8 w-auto shrink-0 object-contain brightness-110"
            />
            {sidebarCollapsed ? null : (
              <span className="min-w-0 text-[0.8125rem] leading-[1.22] font-semibold tracking-[-0.015em] text-white">
                KAVI&apos;S Construction and Renovation
              </span>
            )}
          </Link>

          <SidebarNavContent pathname={pathname} collapsed={sidebarCollapsed} />

          {/* Minimal Sidebar Footer */}
          <div
            className={cn(
              "shrink-0 border-t border-white/[0.08] p-3",
              sidebarCollapsed ? "flex justify-center" : ""
            )}
          >
            {sidebarCollapsed ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <div
                      className="flex size-9 items-center justify-center rounded-lg bg-white/[0.05] text-neutral-300"
                      tabIndex={0}
                      aria-label="Protected administrator workspace"
                    >
                      <ShieldCheck className="size-4" aria-hidden="true" />
                    </div>
                  }
                />
                <TooltipContent>Protected workspace</TooltipContent>
              </Tooltip>
            ) : (
              <div className="flex items-center gap-2.5 rounded-lg bg-white/[0.04] px-3 py-2.5">
                <ShieldCheck
                  className="size-4 shrink-0 text-neutral-300"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-neutral-200">
                    Protected workspace
                  </p>
                  <p className="truncate text-[0.6875rem] text-neutral-400">
                    Authorized access only
                  </p>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Mobile Navigation Drawer */}
        <Dialog.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <Dialog.Portal>
            <Dialog.Backdrop className="fixed inset-0 z-40 bg-neutral-950/60 backdrop-blur-[2px] transition-opacity duration-200 data-starting-style:opacity-0 data-ending-style:opacity-0 lg:hidden" />
            <Dialog.Popup className="fixed inset-y-0 left-0 z-50 flex w-[min(18rem,calc(100vw-3rem))] flex-col border-r border-white/10 bg-neutral-950 text-white shadow-2xl outline-none transition-transform duration-250 ease-out data-starting-style:-translate-x-full data-ending-style:-translate-x-full lg:hidden">
              <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/[0.08] px-4">
                <Link
                  href="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex min-w-0 items-center gap-2.5 outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-white/30"
                >
                  <Image
                    src="/images/website/logo/company-logo-mark-header.webp"
                    alt="KAVI'S Construction and Renovation logo"
                    width={225}
                    height={186}
                    unoptimized
                    className="h-8 w-auto shrink-0 object-contain brightness-110"
                  />
                  <div className="flex min-w-0 flex-col">
                    <Dialog.Title className="text-[0.8125rem] leading-[1.22] font-semibold tracking-[-0.015em] text-white">
                      KAVI&apos;S Construction and Renovation
                    </Dialog.Title>
                    <Dialog.Description className="sr-only">
                      Administrator navigation menu
                    </Dialog.Description>
                  </div>
                </Link>
                <Dialog.Close
                  aria-label="Close navigation menu"
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-neutral-300 transition-colors duration-150 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <X className="size-4" aria-hidden="true" />
                </Dialog.Close>
              </div>

              <SidebarNavContent
                pathname={pathname}
                collapsed={false}
                onNavigate={() => setMobileMenuOpen(false)}
              />

              <div className="shrink-0 border-t border-white/[0.08] p-3">
                <div className="flex items-center gap-2.5 rounded-lg bg-white/[0.04] px-3 py-2.5">
                  <ShieldCheck
                    className="size-4 shrink-0 text-neutral-300"
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-neutral-200">
                      Protected workspace
                    </p>
                    <p className="truncate text-[0.6875rem] text-neutral-400">
                      Authorized access only
                    </p>
                  </div>
                </div>
              </div>
            </Dialog.Popup>
          </Dialog.Portal>
        </Dialog.Root>

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Minimal Sticky Header */}
          <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-neutral-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              {/* Mobile Drawer Trigger */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileMenuOpen}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-700 transition-colors duration-150 outline-none hover:bg-neutral-100 hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 lg:hidden"
              >
                <Menu className="size-4" aria-hidden="true" />
              </button>

              {/* Desktop Sidebar Collapse Toggle */}
              <button
                type="button"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                aria-label={
                  sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"
                }
                aria-expanded={!sidebarCollapsed}
                aria-controls="admin-desktop-sidebar"
                className="hidden size-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200 bg-white text-neutral-600 transition-colors duration-150 outline-none hover:bg-neutral-100 hover:text-neutral-950 focus-visible:ring-2 focus-visible:ring-neutral-900/20 lg:inline-flex"
              >
                {sidebarCollapsed ? (
                  <PanelLeftOpen className="size-4" aria-hidden="true" />
                ) : (
                  <PanelLeftClose className="size-4" aria-hidden="true" />
                )}
              </button>

              <div
                className="hidden h-5 w-px bg-neutral-200 sm:block"
                aria-hidden="true"
              />

              {/* Compact exact logo mark on mobile/tablet navbar */}
              <Link
                href="/admin"
                aria-label="KAVI'S Construction and Renovation – Admin Dashboard"
                className="inline-flex shrink-0 items-center gap-2 lg:hidden"
              >
                <Image
                  src="/images/website/logo/company-logo-mark-header.webp"
                  alt="KAVI'S Construction and Renovation logo"
                  width={225}
                  height={186}
                  unoptimized
                  className="h-7 w-auto shrink-0 object-contain"
                />
              </Link>

              <span className="truncate text-[0.9375rem] font-semibold tracking-[-0.02em] text-neutral-950">
                {pageTitle}
              </span>
            </div>

            {/* Administrator Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger
                disabled={isSigningOut}
                aria-label="Administrator account menu"
                className="inline-flex h-10 max-w-[14rem] shrink-0 items-center gap-2.5 rounded-lg border border-neutral-200 bg-white py-1 pr-2.5 pl-1.5 text-left transition-colors duration-150 outline-none hover:border-neutral-300 hover:bg-neutral-50 focus-visible:ring-2 focus-visible:ring-neutral-900/20 disabled:pointer-events-none disabled:opacity-60"
              >
                <span
                  className="flex size-7 shrink-0 items-center justify-center rounded-md bg-neutral-950 text-[0.6875rem] font-semibold tracking-[0.02em] text-white"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span className="hidden min-w-0 truncate text-sm font-medium text-neutral-900 sm:block">
                  {admin.name}
                </span>
                <ChevronDown
                  className="size-3.5 shrink-0 text-neutral-500"
                  aria-hidden="true"
                />
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" sideOffset={8}>
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="space-y-0.5 py-2.5">
                    <p className="truncate text-sm font-semibold text-neutral-950">
                      {admin.name}
                    </p>
                    <p className="truncate text-xs font-normal text-neutral-600">
                      {admin.email}
                    </p>
                    <p className="pt-1 text-[0.6875rem] font-medium tracking-[0.08em] text-neutral-500 uppercase">
                      Administrator
                    </p>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>

                <DropdownMenuSeparator />

                <DropdownMenuItem
                  variant="destructive"
                  disabled={isSigningOut}
                  closeOnClick={false}
                  onClick={() => {
                    void handleSignOut();
                  }}
                >
                  {isSigningOut ? (
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <LogOut className="size-4" aria-hidden="true" />
                  )}
                  <span>{isSigningOut ? "Signing out…" : "Sign out"}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>

          {/* Optional Sign-Out Error Feedback */}
          {signOutError ? (
            <div
              role="alert"
              aria-live="assertive"
              className="mx-auto mt-4 flex w-full max-w-[1360px] items-center gap-2.5 px-4 sm:px-6 lg:px-8"
            >
              <div className="flex w-full items-center gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                <AlertCircle
                  className="size-4 shrink-0 text-red-700"
                  aria-hidden="true"
                />
                <span>{signOutError}</span>
              </div>
            </div>
          ) : null}

          {/* Main Workspace Area */}
          <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
            {children}
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
