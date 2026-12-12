import {
  getClientStorageItem,
  getPendingPartnerInvitePath,
  PENDING_APP_DESTINATION_KEY,
  removeClientStorageItem,
  setClientStorageItem,
} from "@shared/lib/clientPersistence";

export const appEntryDestinations = {
  today: "/dashboard",
  food: "/meals?section=add",
  photo: "/meals?mode=photo",
  barcode: "/meals?mode=barcode",
  repeat: "/meals?section=templates",
  manual: "/meals?section=add&tool=composer",
  progress: "/progress",
  water: "/progress?section=water",
  reminders: "/reminders",
  assistant: "/coach",
  community: "/community",
  learning: "/community?section=learning",
  recipes: "/recipes",
  telegram: "/profile#telegram-connect",
} as const;

export type AppEntryDestination = (typeof appEntryDestinations)[keyof typeof appEntryDestinations];
export const createAppEntryHref = (path: AppEntryDestination) => `/login?continue=${encodeURIComponent(path)}`;
const allowedDestinations = new Set<string>(Object.values(appEntryDestinations));
const INTENT_LIFETIME_MS = 60 * 60 * 1000;

export const rememberAppDestination = (path: string) => {
  if (!allowedDestinations.has(path)) return false;
  setClientStorageItem(PENDING_APP_DESTINATION_KEY, JSON.stringify({ path, createdAt: Date.now() }));
  return true;
};

export const getPendingAppDestinationPath = (): AppEntryDestination | null => {
  const raw = getClientStorageItem(PENDING_APP_DESTINATION_KEY);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && "path" in value && "createdAt" in value &&
      typeof value.path === "string" && allowedDestinations.has(value.path) &&
      typeof value.createdAt === "number" && Number.isFinite(value.createdAt) &&
      Date.now() >= value.createdAt && Date.now() - value.createdAt < INTENT_LIFETIME_MS) {
      return value.path as AppEntryDestination;
    }
  } catch {
    // A malformed navigation preference must never block authentication.
  }
  removeClientStorageItem(PENDING_APP_DESTINATION_KEY);
  return null;
};

export const takeAppDestinationAfterOnboarding = (onboardingCompleted: boolean) => {
  if (!onboardingCompleted || getPendingPartnerInvitePath()) return null;
  const path = getPendingAppDestinationPath();
  removeClientStorageItem(PENDING_APP_DESTINATION_KEY);
  return path;
};
