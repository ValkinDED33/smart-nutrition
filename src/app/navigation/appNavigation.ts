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

const ASSISTANT_CHAT_TARGET = "/coach?section=chat";

export const desktopNavigationItems: AppNavigationItem[] = [
  { value: "/dashboard", labelKey: "navigation.today", access: "authenticated", icon: House },
  { value: "/meals", labelKey: "navigation.food", access: "authenticated", icon: Utensils },
  { value: "/recipes", labelKey: "navigation.recipes", access: "authenticated", icon: BookOpen },
  { value: "/coach", target: ASSISTANT_CHAT_TARGET, labelKey: "navigation.coach", access: "authenticated", icon: Bot },
  { value: "/reminders", labelKey: "navigation.reminders", access: "authenticated", icon: Bell },
  {
    value: "/women-health",
    labelKey: "navigation.womenHealth",
    access: "womenHealth",
    icon: Baby,
  },
  { value: "/community", labelKey: "navigation.community", access: "authenticated", icon: UsersRound },
  { value: "/progress", labelKey: "navigation.progress", access: "authenticated", icon: BarChart3 },
  { value: "/profile", labelKey: "navigation.profile", access: "authenticated", icon: UserRound },
  { value: "/admin", labelKey: "navigation.admin", access: "adminCenter", icon: ShieldCheck },
];

export const mobileNavigationItems: AppNavigationItem[] = [
  { value: "/dashboard", labelKey: "navigation.today", access: "authenticated", icon: House },
  { value: "/meals", labelKey: "navigation.food", access: "authenticated", icon: Utensils },
  { value: "/coach", target: ASSISTANT_CHAT_TARGET, labelKey: "navigation.coach", access: "authenticated", icon: Bot },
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

export const isNavigationItemActive = (
  item: Pick<AppNavigationItem, "value">,
  pathname: string,
) => pathname === item.value || pathname.startsWith(`${item.value}/`);

export const getActiveMobileNavigation = (pathname: string) =>
  mobileNavigationItems.find((item) => item.value !== "more" &&
    isNavigationItemActive(item, pathname))?.value ?? "more";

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
