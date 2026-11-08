import type { AssistantMotivationStyle } from "@domain/profile/types";
import { getLocalDateKey } from "@shared/lib/date";
import { getClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import { showSafeNotification } from "@shared/lib/notifications";

const DELIVERY_KEY = "smart-nutrition.notification-delivery";
const pendingUsers = new Set<string>();
type Delivery = { day: string; keys: string[]; lastAt: number };
export type HabitNotification = { key: string; title: string; body: string; href: string; priority: number };

export const isHabitReminderDue = (nowMinutes: number, time: string, windowMinutes = 30) => {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return false;
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const delay = nowMinutes - hour * 60 - minute;
  return nowMinutes >= 8 * 60 && nowMinutes < 21 * 60 + 30 && delay >= 0 && delay < windowMinutes;
};

const readDeliveries = (): Map<string, Delivery> => {
  try {
    const value: unknown = JSON.parse(getClientStorageItem(DELIVERY_KEY) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return new Map();
    return new Map(Object.entries(value).filter(([, row]) => row && typeof row.day === "string" && Array.isArray(row.keys) && row.keys.every((key: unknown) => typeof key === "string") && Number.isFinite(row.lastAt)));
  } catch { return new Map(); }
};

export const deliverHabitNotification = async ({ userId, now, style, candidates, isActive = () => true }: {
  userId: string; now: Date; style: AssistantMotivationStyle; candidates: HabitNotification[]; isActive?: () => boolean;
}) => {
  if (!userId || pendingUsers.has(userId) || !isActive() || !candidates.length) return false;
  const day = getLocalDateKey(now), nowMs = now.getTime();
  const deliveries = readDeliveries();
  const stored = deliveries.get(userId);
  const previous = stored?.day === day ? stored : { day, keys: [], lastAt: 0 };
  const cooldownMs = (style === "gentle" ? 90 : 60) * 60_000;
  if (previous.keys.length >= (style === "gentle" ? 2 : 3) || (previous.lastAt > 0 && nowMs - previous.lastAt < cooldownMs)) return false;
  const candidate = candidates.filter((item) => !previous.keys.includes(item.key)).sort((a, b) => b.priority - a.priority)[0];
  if (!candidate) return false;
  pendingUsers.add(userId);
  try {
    const result = await showSafeNotification(candidate.title, { body: candidate.body, silent: true,
      tag: `sn-habit:${userId}:${day}:${candidate.key}`, data: { url: candidate.href } }, isActive);
    if (!result.ok) return false;
    // This is a delivery-suppression preference, never a reminder or user-data store.
    const fresh = readDeliveries();
    const freshStored = fresh.get(userId);
    const current = freshStored?.day === day ? freshStored : previous;
    const next = new Map([...fresh].filter(([, value]) => value.day === day).slice(-9));
    next.set(userId, { day, keys: [...new Set([...current.keys, candidate.key])].slice(-3), lastAt: nowMs });
    setClientStorageItem(DELIVERY_KEY, JSON.stringify(Object.fromEntries(next)));
    return true;
  } finally { pendingUsers.delete(userId); }
};
