import { beforeEach, describe, expect, it, vi } from "vitest";
import { deliverHabitNotification, isHabitReminderDue, type HabitNotification } from "./habitReminderPolicy";
import { getClientStorageItem, removeClientStorageItem } from "@shared/lib/clientPersistence";
import { showSafeNotification } from "@shared/lib/notifications";

vi.mock("@shared/lib/notifications", () => ({ showSafeNotification: vi.fn() }));
const deliveryKey = "smart-nutrition.notification-delivery";
const candidates = [
  { key: "motivation", title: "Plan", body: "One step", href: "/meals?section=add", priority: 10 },
  { key: "lunch", title: "Lunch", body: "Log meal", href: "/meals?section=add&mealType=lunch", priority: 80 },
] satisfies [HabitNotification, HabitNotification];
const now = new Date(2026, 10, 5, 13, 0);
beforeEach(() => { removeClientStorageItem(deliveryKey); vi.mocked(showSafeNotification).mockReset().mockResolvedValue({ ok: true }); });

describe("existing browser habit notification policy", () => {
  it("uses bounded current windows and does not catch up old reminders or wake at night", () => {
    expect(isHabitReminderDue(13 * 60, "08:00")).toBe(false);
    expect(isHabitReminderDue(13 * 60 + 15, "13:00")).toBe(true);
    expect(isHabitReminderDue(13 * 60 + 30, "13:00")).toBe(false);
    expect(isHabitReminderDue(23 * 60, "23:00")).toBe(false);
    expect(isHabitReminderDue(13 * 60, "broken")).toBe(false);
    expect(isHabitReminderDue(13 * 60, "25:00")).toBe(false);
  });
  it("delivers one relevant candidate, scopes cooldown by user, and remembers only confirmed delivery", async () => {
    expect(await deliverHabitNotification({ userId: "a", now, style: "gentle", candidates })).toBe(true);
    expect(showSafeNotification).toHaveBeenCalledTimes(1);
    expect(showSafeNotification).toHaveBeenCalledWith("Lunch", expect.objectContaining({ data: { url: candidates[1].href } }), expect.any(Function));
    expect(await deliverHabitNotification({ userId: "a", now, style: "gentle", candidates })).toBe(false);
    expect(await deliverHabitNotification({ userId: "b", now, style: "gentle", candidates })).toBe(true);
    expect(getClientStorageItem(deliveryKey)).not.toContain("Log meal");
  });
  it("does not count a failed system notification as delivered", async () => {
    vi.mocked(showSafeNotification).mockResolvedValueOnce({ ok: false, reason: "show-failed" });
    expect(await deliverHabitNotification({ userId: "a", now, style: "direct", candidates })).toBe(false);
    expect(getClientStorageItem(deliveryKey)).toBeNull();
    expect(await deliverHabitNotification({ userId: "a", now, style: "direct", candidates })).toBe(true);
  });
  it("applies gentle frequency, prevents overlapping calls and resets on the next local day", async () => {
    const send = (date: Date, key: string) => deliverHabitNotification({ userId: "a", now: date, style: "gentle", candidates: [{ ...candidates[0], key }] });
    expect(await Promise.all([send(now, "one"), send(now, "two")])).toEqual([true, false]);
    expect(await send(new Date(2026, 10, 5, 14, 0), "two")).toBe(false);
    expect(await send(new Date(2026, 10, 5, 14, 30), "two")).toBe(true);
    expect(await send(new Date(2026, 10, 5, 18, 0), "three")).toBe(false);
    expect(await send(new Date(2026, 10, 6, 13, 0), "one")).toBe(true);
  });
  it("does not deliver after its owner has unmounted", async () => {
    expect(await deliverHabitNotification({ userId: "a", now, style: "gentle", candidates, isActive: () => false })).toBe(false);
    expect(showSafeNotification).not.toHaveBeenCalled();
  });
});
