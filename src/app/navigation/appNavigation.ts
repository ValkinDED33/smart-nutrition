import {
  Baby,
  BookOpen,
  BarChart3,
  Bot,
  ShieldCheck,
  House,
  Ellipsis,
  Bell,
  Utensils,
  UserRound,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { UserRole } from "@domain/user/types";
import { canAccessAdminCenter } from "@domain/user/roles";

type NavigationAccess = "authenticated" | "adminCenter" | "womenHealth";
type NavigationContext = {
  womenHealthVisible?: boolean;
};

export interface AppNavigationItem {
  value: string;
  labelKey: string;
  access: NavigationAccess;
  icon?: LucideIcon;
  target?: string;
}

export const desktopNavigationItems: AppNavigationItem[] = [
  { value: "/dashboard", labelKey: "navigation.dashboard", access: "authenticated" },
  { value: "/meals", labelKey: "navigation.food", access: "authenticated" },
  { value: "/recipes", labelKey: "navigation.recipes", access: "authenticated" },
  { value: "/coach", labelKey: "navigation.coach", access: "authenticated" },
  {
    value: "/women-health",
    labelKey: "navigation.womenHealth",
    access: "womenHealth",
  },
  { value: "/community", labelKey: "navigation.community", access: "authenticated" },
  { value: "/progress", labelKey: "navigation.progress", access: "authenticated" },
  { value: "/profile", labelKey: "navigation.profile", access: "authenticated" },
  { value: "/admin", labelKey: "navigation.admin", access: "adminCenter" },
];

export const mobileNavigationItems: AppNavigationItem[] = [
  { value: "/dashboard", labelKey: "navigation.today", access: "authenticated", icon: House },
  { value: "/meals", labelKey: "navigation.food", access: "authenticated", icon: Utensils },
  { value: "/coach", target: "/coach?section=chat", labelKey: "navigation.coach", access: "authenticated", icon: Bot },
  { value: "/progress", labelKey: "navigation.progress", access: "authenticated", icon: BarChart3 },
  { value: "more", labelKey: "navigation.more", access: "authenticated", icon: Ellipsis },
];

export const mobileMoreNavigationItems: AppNavigationItem[] = [
  { value: "/reminders", labelKey: "navigation.reminders", access: "authenticated", icon: Bell },
  {
    value: "/recipes",
    labelKey: "navigation.recipes",
    access: "authenticated",
    icon: BookOpen,
  },
  {
    value: "/women-health",
    labelKey: "navigation.womenHealth",
    access: "womenHealth",
    icon: Baby,
  },
  {
    value: "/community",
    labelKey: "navigation.community",
    access: "authenticated",
    icon: UsersRound,
  },
  {
    value: "/profile",
    labelKey: "navigation.profile",
    access: "authenticated",
    icon: UserRound,
  },
  {
    value: "/admin",
    labelKey: "navigation.admin",
    access: "adminCenter",
    icon: ShieldCheck,
  },
];

export const getActiveMobileNavigation = (pathname: string) =>
  mobileNavigationItems.find((item) => item.value !== "more" &&
    (pathname === item.value || pathname.startsWith(`${item.value}/`)))?.value ?? "more";

export const adminRouteRoles: UserRole[] = [
  "HELPER",
  "NUTRITIONIST",
  "MODERATOR",
  "ADMIN",
  "OWNER",
  "SUPER_ADMIN",
];

const canAccessNavigationItem = (
  item: AppNavigationItem,
  role: UserRole | null | undefined,
  context: NavigationContext = {}
) =>
  item.access === "authenticated" ||
  (item.access === "womenHealth" && Boolean(context.womenHealthVisible)) ||
  (item.access === "adminCenter" && canAccessAdminCenter(role));

export const getVisibleNavigationItems = (
  items: AppNavigationItem[],
  role: UserRole | null | undefined,
  context: NavigationContext = {}
) => items.filter((item) => canAccessNavigationItem(item, role, context));
