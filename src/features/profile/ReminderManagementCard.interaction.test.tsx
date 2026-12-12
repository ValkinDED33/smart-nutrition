// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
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
const LOAD_ERROR = "Could not load reminders.";
const CREATE_DRAFT = "Call QA tomorrow at 10:00";
const USER_B = "reminder-owner-b";
const REMOTE_CLOUD = "remote-cloud";
const DRAFT_INPUT = "input[placeholder]";
const UPSERT_EVENT = "smart-nutrition:reminder-upserted";
const createStore = () => configureStore({ reducer: { auth: authReducer } });
const user = { id: "reminder-owner-a", name: "Reminder QA", email: "reminder@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };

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
let store: ReturnType<typeof createStore>;
const render = async () => {
  await act(async () => root.render(<Provider store={store}><AppThemeProvider><ReminderManagementCard /></AppThemeProvider></Provider>));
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
const leaveWindow = () => act(async () => window.dispatchEvent(new Event("blur")));
const returnToWindow = () => act(async () => {
  window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange"));
});
const changeOwner = async () => {
  setCachedRemoteStateOwner(USER_B);
  await act(async () => store.dispatch(setCredentials({ user: { ...user, id: USER_B }, syncMode: REMOTE_CLOUD, syncOutbox: store.getState().auth.syncOutbox })));
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.language = "en";
  fixture.list.mockResolvedValue([first, second]);
  clearCachedRemoteState(); setCachedRemoteStateOwner(user.id);
  store = createStore(); store.dispatch(setCredentials({ user, syncMode: REMOTE_CLOUD, syncOutbox: store.getState().auth.syncOutbox }));
  container = document.createElement("div"); document.body.appendChild(container);
  root = createRoot(container); mounted = false;
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals();
  vi.restoreAllMocks(); clearCachedRemoteState(); setCachedRemoteStateOwner(null);
});

describe("canonical reminder operations", () => {
  it("reloads Telegram changes once on return and retains both unsaved drafts", async () => {
    await render();
    const field = container.querySelector<HTMLInputElement>(DRAFT_INPUT)!;
    await input(field, CREATE_DRAFT); await click(button("Edit time", rail(FIRST_TITLE)));
    const schedule = [...container.querySelectorAll<HTMLInputElement>(DRAFT_INPUT)].find((item) => item !== field)!;
    await input(schedule, NEXT_SCHEDULE); await leaveWindow();
    fixture.list.mockResolvedValueOnce([{ ...first, active: false, times: ["12:30"] }, second]);
    await returnToWindow();
    expect(fixture.list).toHaveBeenCalledTimes(2);
    expect(button("Resume", rail(FIRST_TITLE)).disabled).toBe(false);
    expect(field.value).toBe(CREATE_DRAFT); expect(schedule.value).toBe(NEXT_SCHEDULE);
    await returnToWindow(); expect(fixture.list).toHaveBeenCalledTimes(2);
    expect(fixture.create).not.toHaveBeenCalled(); expect(fixture.schedule).not.toHaveBeenCalled();
  });

  it("preserves the visible list during a foreground read and keeps confirmed writes over an older response", async () => {
    await render();
    const action = deferred<ReminderItem>(); fixture.action.mockReturnValueOnce(action.promise);
    await click(button(PAUSE, rail(FIRST_TITLE))); await leaveWindow();
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    await returnToWindow();
    expect(container.textContent).toContain(FIRST_TITLE); expect(button(REFRESH).disabled).toBe(true);
    await act(async () => action.resolve({ ...first, active: false }));
    await act(async () => pending.resolve([first, second]));
    expect(button("Resume", rail(FIRST_TITLE)).disabled).toBe(false);
  });

  it("keeps existing items on return-read failure and clears only that error after recovery", async () => {
    await render(); fixture.action.mockResolvedValueOnce({ ...first, active: false });
    await click(button(PAUSE, rail(FIRST_TITLE))); await leaveWindow();
    fixture.list.mockRejectedValueOnce(new Error("Private read outage")); await returnToWindow();
    expect(container.textContent).toContain(LOAD_ERROR); expect(container.textContent).toContain(FIRST_TITLE);
    expect(container.textContent).toContain(UPDATED_NOTICE);
    await leaveWindow(); await returnToWindow();
    expect(container.textContent).not.toContain(LOAD_ERROR); expect(container.textContent).toContain(UPDATED_NOTICE);
  });

  it("does not leak an old list into the next owner's organizer", async () => {
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    await render(); fixture.list.mockResolvedValueOnce([second]); await changeOwner();
    await act(async () => pending.resolve([first]));
    expect(container.textContent).not.toContain(FIRST_TITLE); expect(container.textContent).toContain(SECOND_TITLE);
  });

  it("does not broadcast a previous owner's late mutation receipt", async () => {
    await render(); const pending = deferred<ReminderItem>(); fixture.action.mockReturnValueOnce(pending.promise);
    const onUpsert = vi.fn(); window.addEventListener(UPSERT_EVENT, onUpsert);
    try {
      await click(button(PAUSE, rail(FIRST_TITLE))); fixture.list.mockResolvedValueOnce([second]); await changeOwner();
      await act(async () => pending.resolve({ ...first, active: false }));
      expect(onUpsert).not.toHaveBeenCalled(); expect(container.textContent).not.toContain(FIRST_TITLE);
      expect(container.textContent).not.toContain(UPDATED_NOTICE);
    } finally { window.removeEventListener(UPSERT_EVENT, onUpsert); }
  });

  it("updates the visible action history and report after a Telegram completion", async () => {
    await render(); await leaveWindow();
    fixture.list.mockResolvedValueOnce([{ ...first, events: [{ id: "telegram-done", action: "done", scheduledFor: null,
      createdAt: new Date().toISOString() }] }, second]);
    await returnToWindow();
    expect(container.textContent).toContain("100% completed");
    expect(container.textContent).toContain("Last: done");
    expect(fixture.action).not.toHaveBeenCalled();
  });

  it("accepts a confirmed remote deletion without discarding the new-reminder draft", async () => {
    await render(); const field = container.querySelector<HTMLInputElement>(DRAFT_INPUT)!;
    await input(field, CREATE_DRAFT); await leaveWindow(); fixture.list.mockResolvedValueOnce([]); await returnToWindow();
    expect(container.textContent).not.toContain(FIRST_TITLE); expect(container.textContent).not.toContain(SECOND_TITLE);
    expect(container.textContent).toContain("No active reminders yet."); expect(field.value).toBe(CREATE_DRAFT);
    expect(fixture.remove).not.toHaveBeenCalled();
  });

  it("aborts an older read and ignores its failure after a newer return snapshot was applied", async () => {
    const old = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(old.promise);
    await render(); const scope = fixture.list.mock.calls[0]![0].scope;
    await leaveWindow(); fixture.list.mockResolvedValueOnce([second]); await returnToWindow();
    expect(scope.signal.aborted).toBe(true);
    await act(async () => old.reject(new Error("Old read failed")));
    expect(container.textContent).not.toContain(FIRST_TITLE); expect(container.textContent).toContain(SECOND_TITLE);
    expect(container.textContent).not.toContain(LOAD_ERROR); expect(button(REFRESH).disabled).toBe(false);
  });

  it("guards repeated manual refresh before React disables the button", async () => {
    await render(); const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    const refresh = button(REFRESH); await act(async () => { refresh.click(); refresh.click(); });
    expect(fixture.list).toHaveBeenCalledTimes(2);
    expect(container.textContent).toContain(FIRST_TITLE);
    await act(async () => pending.resolve([first, second]));
  });

  it("keeps a confirmed deletion out of an older foreground snapshot", async () => {
    await render(); await click(button("Delete", rail(FIRST_TITLE)));
    const removal = deferred<void>(); fixture.remove.mockReturnValueOnce(removal.promise);
    await click(button("Yes, delete", rail(FIRST_TITLE))); await leaveWindow();
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise); await returnToWindow();
    await act(async () => removal.resolve()); await act(async () => pending.resolve([first, second]));
    expect(container.textContent).not.toContain(FIRST_TITLE); expect(container.textContent).toContain(DELETED_NOTICE);
    expect(fixture.remove).toHaveBeenCalledOnce();
  });

  it("keeps an in-flight creation confirmed after an older return list finishes", async () => {
    await render(); const creating = deferred<ReminderItem>(); fixture.create.mockReturnValueOnce(creating.promise);
    await input(container.querySelector<HTMLInputElement>(DRAFT_INPUT)!, CREATE_DRAFT); await click(button("Create"));
    await leaveWindow(); const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    await returnToWindow(); await act(async () => creating.resolve(reminder("new", "Created while refreshing")));
    await act(async () => pending.resolve([first, second]));
    expect(container.textContent).toContain("Created while refreshing"); expect(container.textContent).toContain(CREATED_NOTICE);
    expect(fixture.create).toHaveBeenCalledOnce();
  });

  it("does not erase a mutation error when a read succeeds", async () => {
    await render(); fixture.action.mockRejectedValueOnce(new Error("Mutation outage"));
    await click(button(PAUSE, rail(FIRST_TITLE))); await leaveWindow(); await returnToWindow();
    expect(container.textContent).toContain(FAILED_NOTICE); expect(container.textContent).not.toContain(LOAD_ERROR);
  });

  it("does not send an old account's button action before its React subtree is removed", async () => {
    await render(); const pause = button(PAUSE, rail(FIRST_TITLE));
    await act(async () => {
      setCachedRemoteStateOwner(USER_B);
      store.dispatch(setCredentials({ user: { ...user, id: USER_B }, syncMode: REMOTE_CLOUD, syncOutbox: store.getState().auth.syncOutbox }));
      pause.click();
    });
    expect(fixture.action).not.toHaveBeenCalled();
  });

  it("waits until visible and coalesces visibility/focus notifications", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible"); await render();
    visibility.mockReturnValue("hidden");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
    expect(fixture.list).toHaveBeenCalledOnce();
    visibility.mockReturnValue("visible"); await returnToWindow(); expect(fixture.list).toHaveBeenCalledTimes(2);
  });

  it("blocks stale reminder mutations while retaining editable drafts through refresh failure", async () => {
    await render(); await click(button("Edit time", rail(FIRST_TITLE)));
    const field = [...container.querySelectorAll<HTMLInputElement>(DRAFT_INPUT)].find((item) => item.placeholder !== "Example: Call the doctor at 10:00")!;
    await leaveWindow(); const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise);
    const done = button("Done", rail(FIRST_TITLE));
    await act(async () => { window.dispatchEvent(new Event("focus")); done.click(); });
    expect(fixture.action).not.toHaveBeenCalled(); expect(button("Save").disabled).toBe(true);
    expect(field.disabled).toBe(false); await input(field, NEXT_SCHEDULE);
    await act(async () => pending.reject(new Error("Read failed")));
    expect(button("Done", rail(FIRST_TITLE)).disabled).toBe(true); expect(button("Save").disabled).toBe(true);
    expect(field.value).toBe(NEXT_SCHEDULE); expect(field.disabled).toBe(false);
    await click(button(REFRESH));
    expect(button("Save").disabled).toBe(false); expect(button("Done", rail(FIRST_TITLE)).disabled).toBe(false);
    expect(fixture.action).not.toHaveBeenCalled(); expect(fixture.schedule).not.toHaveBeenCalled();
  });

  it("removes return listeners and aborts the pending read on unmount", async () => {
    const pending = deferred<ReminderItem[]>(); fixture.list.mockReturnValueOnce(pending.promise); await render();
    const scope = fixture.list.mock.calls[0]![0].scope;
    await act(async () => root.unmount()); mounted = false; expect(scope.signal.aborted).toBe(true);
    await leaveWindow(); await returnToWindow(); expect(fixture.list).toHaveBeenCalledOnce();
    await act(async () => pending.resolve([first]));
  });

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
    await input(container.querySelector<HTMLInputElement>(DRAFT_INPUT)!, CREATE_DRAFT);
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
    const onUpsert = vi.fn(); window.addEventListener(UPSERT_EVENT, onUpsert);
    try {
      await click(button(PAUSE, rail(FIRST_TITLE)));
      await act(async () => root.unmount()); mounted = false;
      await act(async () => pending.resolve({ ...first, active: false }));
      expect(onUpsert).not.toHaveBeenCalled();
    } finally { window.removeEventListener(UPSERT_EVENT, onUpsert); }
  });

  it("keeps a new draft typed while a previous reminder is being saved", async () => {
    await render();
    const pending = deferred<ReminderItem>(); fixture.create.mockReturnValueOnce(pending.promise);
    const field = container.querySelector<HTMLInputElement>(DRAFT_INPUT)!;
    await input(field, CREATE_DRAFT);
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
    expect(container.textContent).toContain(LOAD_ERROR);
    expect(container.textContent).not.toContain("No active reminders yet.");
    expect(container.textContent).not.toContain("Internal read failure");
    await click(button(REFRESH));
    expect(container.textContent).toContain(FIRST_TITLE);
    expect(container.textContent).not.toContain(LOAD_ERROR);
  });
});
