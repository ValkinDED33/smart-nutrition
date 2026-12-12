// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReminderItem } from "@shared/api/reminders";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { dispatchReminderUpserted } from "./reminderEvents";
import ReminderManagementCard from "./ReminderManagementCard";

const fixture = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), action: vi.fn(), schedule: vi.fn(), remove: vi.fn(),
  language: "en" as "en" | "pl" | "uk",
}));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@shared/api/reminders", () => ({
  listRemoteReminders: fixture.list, createRemoteReminder: fixture.create,
  updateRemoteReminderAction: fixture.action, updateRemoteReminderSchedule: fixture.schedule,
  deleteRemoteReminder: fixture.remove,
}));

const FIRST_TITLE = "Morning QA reminder";
const SECOND_TITLE = "Evening QA reminder";
const REFRESH = "Refresh";
const PAUSE = "Pause";
const NEXT_SCHEDULE = "17:30";
const UPDATED_NOTICE = "Reminder updated.";
const CREATED_NOTICE = "Reminder created.";
const DELETED_NOTICE = "Reminder deleted.";
const FAILED_NOTICE = "Could not update the reminder.";

const reminder = (id: string, title: string): ReminderItem => ({
  id, title, type: "task", dose: "", times: ["10:00"], timezone: "Europe/Warsaw",
  durationDays: null, repeat: "daily", trigger: null, active: true, nextRunAt: null,
  lastSentAt: null, createdAt: "2026-12-11T08:00:00Z", updatedAt: "2026-12-11T08:00:00Z", events: [],
});
const first = reminder("morning", FIRST_TITLE);
const second = reminder("evening", SECOND_TITLE);
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
};

let root: Root;
let container: HTMLDivElement;
let mounted: boolean;
const render = async () => {
  await act(async () => root.render(<AppThemeProvider><ReminderManagementCard /></AppThemeProvider>));
  mounted = true;
};
const button = (label: string, within: ParentNode = container) => {
  const element = [...within.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label);
  if (!element) throw new Error(`Missing reminder action: ${label}`);
  return element;
};
const rail = (title: string) => {
  const element = [...container.querySelectorAll<HTMLElement>("[data-reminder-mobile-action-rail]")]
    .find((item) => item.parentElement?.textContent?.includes(title));
  if (!element) throw new Error(`Missing reminder: ${title}`);
  return element;
};
const click = async (element: HTMLButtonElement) => { await act(async () => element.click()); };
const input = async (element: HTMLInputElement, value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.language = "en";
  fixture.list.mockResolvedValue([first, second]);
  container = document.createElement("div"); document.body.appendChild(container);
  root = createRoot(container); mounted = false;
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals();
});

describe("canonical reminder operations", () => {
  it("keeps a confirmed assistant reminder when the initial older list finishes", async () => {
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    await render();
    await act(async () => dispatchReminderUpserted(second));
    await act(async () => pending.resolve([first]));
    expect(container.textContent).toContain(FIRST_TITLE);
    expect(container.textContent).toContain(SECOND_TITLE);
  });

  it("does not replace a confirmed schedule with an older refresh snapshot", async () => {
    await render();
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    await click(button(REFRESH));
    await act(async () => dispatchReminderUpserted({ ...first, times: [NEXT_SCHEDULE] }));
    await act(async () => pending.resolve([first, second]));
    expect(container.textContent).toContain(NEXT_SCHEDULE);
  });

  it("keeps separate action locks until each reminder is confirmed", async () => {
    await render();
    const a = deferred<ReminderItem>(), b = deferred<ReminderItem>();
    fixture.action.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
    await click(button(PAUSE, rail(FIRST_TITLE)));
    await click(button(PAUSE, rail(SECOND_TITLE)));
    expect(button(PAUSE, rail(FIRST_TITLE)).disabled).toBe(true);
    expect(button(PAUSE, rail(SECOND_TITLE)).disabled).toBe(true);
    await act(async () => a.resolve({ ...first, active: false }));
    expect(button(PAUSE, rail(SECOND_TITLE)).disabled).toBe(true);
    await act(async () => b.resolve({ ...second, active: false }));
    expect(button("Resume", rail(FIRST_TITLE)).disabled).toBe(false);
    expect(button("Resume", rail(SECOND_TITLE)).disabled).toBe(false);
  });

  it("guards the same action before React commits the disabled state", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.action.mockReturnValue(pending.promise);
    const pause = button(PAUSE, rail(FIRST_TITLE));
    await act(async () => { pause.click(); pause.click(); });
    expect(fixture.action).toHaveBeenCalledOnce();
    await act(async () => pending.resolve({ ...first, active: false }));
  });

  it("does not create twice on repeated form submission", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.create.mockReturnValue(pending.promise);
    await input(container.querySelector<HTMLInputElement>("input[placeholder]")!, "Call QA tomorrow at 10:00");
    const form = container.querySelector<HTMLFormElement>("[data-reminder-mobile-create-form]")!;
    await act(async () => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fixture.create).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain(CREATED_NOTICE);
    await act(async () => pending.resolve(reminder("created", "Confirmed QA reminder")));
    expect(container.textContent).toContain(CREATED_NOTICE);
  });

  it("does not let an older refresh overwrite a newer language reload", async () => {
    await render();
    const older = deferred<ReminderItem[]>(), newer = deferred<ReminderItem[]>();
    fixture.list.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    await click(button(REFRESH));
    fixture.language = "pl"; await render();
    await act(async () => newer.resolve([{ ...first, times: [NEXT_SCHEDULE] }]));
    await act(async () => older.resolve([first]));
    expect(container.textContent).toContain(NEXT_SCHEDULE);
  });

  it("keeps the previous canonical item and offers another attempt on failure", async () => {
    await render();
    fixture.action.mockRejectedValueOnce(new Error("Private provider failure"));
    await click(button(PAUSE, rail(FIRST_TITLE)));
    expect(container.textContent).toContain(FAILED_NOTICE);
    expect(container.textContent).not.toContain(UPDATED_NOTICE);
    expect(container.textContent).not.toContain("Private provider failure");
    expect(button(PAUSE, rail(FIRST_TITLE)).disabled).toBe(false);
    fixture.action.mockResolvedValueOnce({ ...first, active: false });
    await click(button(PAUSE, rail(FIRST_TITLE)));
    expect(container.textContent).toContain(UPDATED_NOTICE);
    expect(button("Resume", rail(FIRST_TITLE)).disabled).toBe(false);
  });

  it("does not reintroduce a deleted reminder from an earlier snapshot", async () => {
    await render();
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    // The confirmation starts before refresh hides the list; its receipt arrives afterwards.
    await click(button("Delete", rail(FIRST_TITLE)));
    const removal = deferred<void>(); fixture.remove.mockReturnValueOnce(removal.promise);
    await click(button("Yes, delete", rail(FIRST_TITLE)));
    await click(button(REFRESH));
    await act(async () => removal.resolve());
    await act(async () => pending.resolve([first, second]));
    expect(container.textContent).not.toContain(FIRST_TITLE);
    expect(container.textContent).toContain(SECOND_TITLE);
    expect(container.textContent).toContain(DELETED_NOTICE);
  });

  it("does not broadcast a write receipt after leaving the reminder screen", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.action.mockReturnValueOnce(pending.promise);
    const onUpsert = vi.fn(); window.addEventListener("smart-nutrition:reminder-upserted", onUpsert);
    try {
      await click(button(PAUSE, rail(FIRST_TITLE)));
      await act(async () => root.unmount()); mounted = false;
      await act(async () => pending.resolve({ ...first, active: false }));
      expect(onUpsert).not.toHaveBeenCalled();
    } finally { window.removeEventListener("smart-nutrition:reminder-upserted", onUpsert); }
  });

  it("keeps a new draft typed while a previous reminder is being saved", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.create.mockReturnValueOnce(pending.promise);
    const field = container.querySelector<HTMLInputElement>("input[placeholder]")!;
    await input(field, "Call QA tomorrow at 10:00");
    await click(button("Create"));
    await input(field, "Walk QA tomorrow at 18:00");
    await act(async () => pending.resolve(reminder("created", "Confirmed QA reminder")));
    expect(field.value).toBe("Walk QA tomorrow at 18:00");
    expect(container.textContent).toContain(CREATED_NOTICE);
  });

  it("does not close a different schedule editor when an earlier save finishes", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.schedule.mockReturnValueOnce(pending.promise);
    await click(button("Edit time", rail(FIRST_TITLE)));
    await click(button("Save"));
    await click(button("Edit time", rail(SECOND_TITLE)));
    await act(async () => pending.resolve({ ...first, times: [NEXT_SCHEDULE] }));
    expect(button("Save").disabled).toBe(false);
    expect(container.textContent).toContain(NEXT_SCHEDULE);
  });

  it("does not let an older failed operation overwrite a newer success", async () => {
    await render();
    const pending = deferred<ReminderItem>();
    fixture.action.mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ ...second, active: false });
    await click(button(PAUSE, rail(FIRST_TITLE)));
    await click(button(PAUSE, rail(SECOND_TITLE)));
    await act(async () => pending.reject(new Error("Old failure")));
    expect(container.textContent).toContain(UPDATED_NOTICE);
    expect(container.textContent).not.toContain(FAILED_NOTICE);
    expect(button(PAUSE, rail(FIRST_TITLE)).disabled).toBe(false);
  });

  it("shows a failed list request and can recover through Refresh", async () => {
    fixture.list.mockRejectedValueOnce(new Error("Internal read failure"));
    await render();
    expect(container.textContent).toContain("Could not load reminders.");
    expect(container.textContent).not.toContain("Internal read failure");
    await click(button(REFRESH));
    expect(container.textContent).toContain(FIRST_TITLE);
    expect(container.textContent).not.toContain("Could not load reminders.");
  });
});
