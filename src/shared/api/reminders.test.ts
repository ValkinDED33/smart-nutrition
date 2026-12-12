import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listRemoteReminders,
  updateRemoteReminderAction,
  createRemoteReminder,
  updateRemoteReminderSchedule,
  deleteRemoteReminder,
} from "./reminders";

const authRemoteMock = vi.hoisted(() => ({
  requestRemote: vi.fn(),
}));

vi.mock("./authRemote", () => authRemoteMock);

const REMINDER_NEXT_RUN_AT = "2026-06-22T08:00:00.000Z";
const REMINDER_CREATED_AT = "2026-06-22T07:00:00.000Z";

const createReminderItem = (overrides = {}) => ({
  id: "task-1",
  type: "task",
  title: "Call doctor",
  dose: "",
  times: ["10:00"],
  timezone: "Europe/Warsaw",
  durationDays: 1,
  repeat: "once",
  trigger: null,
  active: true,
  nextRunAt: REMINDER_NEXT_RUN_AT,
  lastSentAt: null,
  createdAt: REMINDER_CREATED_AT,
  updatedAt: REMINDER_CREATED_AT,
  events: [],
  ...overrides,
});

describe("reminders api", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([undefined, null, {}, { items: null }, { items: [createReminderItem(), { id: "broken" }] }])(
    "rejects an incomplete list instead of replacing existing reminders with an empty result: %j", async (data) => {
      authRemoteMock.requestRemote.mockResolvedValueOnce({ data });
      await expect(listRemoteReminders()).rejects.toThrow();
    },
  );

  it("accepts a confirmed empty list", async () => {
    authRemoteMock.requestRemote.mockResolvedValueOnce({ data: { items: [] } });
    await expect(listRemoteReminders()).resolves.toEqual([]);
  });

  it("passes the existing owner scope and abort signal through every reminder operation", async () => {
    const scope = { expectedUserId: "reminder-owner", signal: new AbortController().signal, assertCurrent: vi.fn() };
    authRemoteMock.requestRemote.mockResolvedValue({ data: { items: [], item: createReminderItem() } });
    await listRemoteReminders({ activeOnly: false, scope });
    await createRemoteReminder({ type: "task", text: "Call QA at 10:00" }, scope);
    await updateRemoteReminderAction("task-1", "pause", {}, scope);
    await updateRemoteReminderSchedule("task-1", "12:00", scope);
    await deleteRemoteReminder("task-1", scope);
    expect(authRemoteMock.requestRemote).toHaveBeenCalledTimes(5);
    for (const call of authRemoteMock.requestRemote.mock.calls) {
      expect(call[1]).toEqual(expect.objectContaining({ signal: scope.signal }));
      expect(call[2]).toEqual({ requireAuth: true, scope });
    }
  });

  it("lists inactive and active reminders when requested", async () => {
    authRemoteMock.requestRemote.mockResolvedValueOnce({
      data: {
        items: [
          createReminderItem(),
          createReminderItem({ id: "paused-1", active: false }),
        ],
      },
    });

    const reminders = await listRemoteReminders({ activeOnly: false });

    expect(authRemoteMock.requestRemote).toHaveBeenCalledWith(
      "/reminders",
      { method: "GET" },
      { requireAuth: true }
    );
    expect(reminders).toHaveLength(2);
    expect(reminders[1]).toMatchObject({ id: "paused-1", active: false });
  });

  it("preserves backend after-meal reminder triggers", async () => {
    authRemoteMock.requestRemote.mockResolvedValueOnce({
      data: {
        items: [
          createReminderItem({
            id: "after-lunch-1",
            times: [],
            nextRunAt: null,
            trigger: {
              kind: "after_meal",
              mealType: "lunch",
              offsetMinutes: 20,
              windowStart: "12:00",
              windowEnd: "16:30",
            },
          }),
        ],
      },
    });

    const reminders = await listRemoteReminders({ activeOnly: false });

    expect(reminders[0]).toMatchObject({
      id: "after-lunch-1",
      times: [],
      nextRunAt: null,
      trigger: {
        kind: "after_meal",
        mealType: "lunch",
        offsetMinutes: 20,
        windowStart: "12:00",
        windowEnd: "16:30",
      },
    });
  });

  it("passes snooze duration through the canonical reminder action endpoint", async () => {
    authRemoteMock.requestRemote.mockResolvedValueOnce({
      data: {
        item: createReminderItem({
          nextRunAt: "2026-06-22T08:15:00.000Z",
          events: [
            {
              id: "event-1",
              action: "snoozed",
              scheduledFor: REMINDER_NEXT_RUN_AT,
              createdAt: REMINDER_NEXT_RUN_AT,
            },
          ],
        }),
      },
    });

    const item = await updateRemoteReminderAction("task-1", "snoozed", {
      minutes: 15,
    });

    expect(authRemoteMock.requestRemote).toHaveBeenCalledWith(
      "/reminders/task-1",
      {
        method: "PATCH",
        body: JSON.stringify({ action: "snoozed", minutes: 15 }),
      },
      { requireAuth: true }
    );
    expect(item.nextRunAt).toBe("2026-06-22T08:15:00.000Z");
    expect(item.events[0]?.action).toBe("snoozed");
  });
});
