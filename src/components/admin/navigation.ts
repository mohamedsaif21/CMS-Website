import {
  BarChart3,
  Briefcase,
  Building2,
  FileText,
  Home,
  Image as ImageIcon,
  Inbox,
  LayoutDashboard,
  MessageSquareQuote,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  available: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/admin",
        icon: LayoutDashboard,
        available: true,
      },
      {
        label: "Enquiries",
        href: "/admin/enquiries",
        icon: Inbox,
        available: false,
      },
      {
        label: "Services",
        href: "/admin/services",
        icon: Briefcase,
        available: false,
      },
      {
        label: "Projects",
        href: "/admin/projects",
        icon: Building2,
        available: false,
      },
    ],
  },
  {
    label: "Content",
    items: [
      {
        label: "Homepage",
        href: "/admin/homepage",
        icon: Home,
        available: false,
      },
      {
        label: "Banners",
        href: "/admin/banners",
        icon: ImageIcon,
        available: false,
      },
      {
        label: "Reviews",
        href: "/admin/reviews",
        icon: MessageSquareQuote,
        available: false,
      },
      {
        label: "Blogs",
        href: "/admin/blogs",
        icon: FileText,
        available: false,
      },
    ],
  },
  {
    label: "System",
    items: [
      {
        label: "Analytics",
        href: "/admin/analytics",
        icon: BarChart3,
        available: false,
      },
      {
        label: "Settings",
        href: "/admin/settings",
        icon: Settings,
        available: false,
      },
    ],
  },
];

export const ALL_ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap(
  (group) => group.items
);

export function getAdminPageTitle(pathname: string): string {
  const exact = ALL_ADMIN_NAV_ITEMS.find((item) => item.href === pathname);
  if (exact) {
    return exact.label;
  }

  const nested = ALL_ADMIN_NAV_ITEMS.find(
    (item) => item.href !== "/admin" && pathname.startsWith(`${item.href}/`)
  );

  return nested?.label ?? "Dashboard";
}
