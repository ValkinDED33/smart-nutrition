// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import profileReducer from "@features/profile/profileSlice";
import mealReducer, { replaceMealState } from "@features/meal/mealSlice";
import waterReducer from "@features/water/waterSlice";
import { createWaterDayKey } from "@features/water/waterModel";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import type { AppSnapshot } from "@shared/types/appSnapshot";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import type { AssistantConversationMessage, AssistantRuntimeAction, AssistantRuntimeResponse } from "@domain/assistant/types";
import type { AppLanguage } from "@shared/types/i18n";
import { useAssistantChatStore } from "./model/store";
import { AssistantRuntimeCard } from "./AssistantRuntimeCard";

const fixture = vi.hoisted(() => ({
  ask: vi.fn(), history: vi.fn(), clear: vi.fn(), save: vi.fn(), fallback: vi.fn(), pull: vi.fn(),
  language: "en" as AppLanguage,
}));
vi.mock("@assistant/engine/assistantRuntime", async (original) => ({
  ...await original<typeof import("@assistant/engine/assistantRuntime")>(),
  askAssistantRuntimeQuestion: fixture.ask, loadAssistantConversationHistory: fixture.history,
  clearAssistantRuntimeMemory: fixture.clear, saveAssistantConversationHistory: fixture.save,
  buildGuidedAssistantReply: fixture.fallback,
}));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@shared/api/auth", async (original) => ({
  ...await original<typeof import("@shared/api/auth")>(), pullRemoteAppSnapshot: fixture.pull,
}));
vi.mock("@shared/components/AssistantAvatar", () => ({ AssistantAvatar: () => null }));
vi.mock("@integration/runtime/analyticsEvent", () => ({ trackRuntimeEvent: vi.fn() }));

const QUESTION = "Log 250 ml water";
const ANSWER = "Confirmed 250 ml water";
const PRIVATE_ANSWER = "Private answer for first owner";
const CLEAR = "Clear conversation";
const GUIDANCE = "Guidance only; no action was confirmed.";
const PRIVATE_HISTORY = "Private first-owner history";
const SECOND_HISTORY = "Second-owner history";
const COMPOSER = "[data-assistant-composer]";
const REMOTE_CLOUD = "remote-cloud";
const CHAT_ROUTE = "/coach?section=chat";
const PHOTO_ROUTE = "/meals?mode=photo";
const REFRESH_DATA = "Refresh data";
const WATER_ADDED = "water_added";
const COMPOSER_INPUT = "textarea:not([aria-hidden])";
const SECOND_OWNER = "chat-owner-b";
const NEXT_DRAFT = "Next question draft";
const CONFIRMED_NOTICE = "The action is confirmed";
const TEMPLATE_ID = "new-template";
const CONTEXT_NOTICE = "Could not refresh your current data";
const HISTORY_OUTAGE = "Private history outage";
const user = { id: "chat-owner-a", name: "Chat QA", email: "chat-a@example.test", role: "USER" as const,
  age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const historyMessage = (text: string): AssistantConversationMessage => ({ id: text, role: "assistant", text, mode: REMOTE_CLOUD });
const response = (text = ANSWER, actions: AssistantRuntimeAction[] = []): AssistantRuntimeResponse => ({ text, mode: "agent-action", followUpQuestionIds: [], actions });
const navigationAction: AssistantRuntimeAction = { id: "navigation-qa", ok: true, resultType: "navigation_handoff",
  receipt: { id: "receipt-qa", confirmed: true, status: "confirmed", source: "backend", resultType: "navigation_handoff",
    code: null, message: null, targetRoute: PHOTO_ROUTE, targetSurface: "photo_meal", retryable: false } };
const mutationAction = (resultType = WATER_ADDED): AssistantRuntimeAction => ({ ...navigationAction, resultType,
  receipt: { ...navigationAction.receipt!, resultType, targetRoute: null, targetSurface: null } });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((success, failure) => { resolve = success; reject = failure; });
  return { promise, resolve, reject };
};
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer, water: waterReducer } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>, mounted: boolean;
const snapshot = (): AppSnapshot => ({ profile: store.getState().profile, meal: store.getState().meal,
  water: { ...store.getState().water, consumedMl: 750, lastLoggedOn: createWaterDayKey() }, fridge: null, community: null, updatedAt: "2026-12-12T12:00:00Z" });
const Location = () => { const location = useLocation(); return <output>{location.pathname}{location.search}</output>; };
const render = async () => {
  await act(async () => root.render(<Provider store={store}><AppThemeProvider><MemoryRouter initialEntries={[CHAT_ROUTE]}>
    <Location /><AssistantRuntimeCard />
  </MemoryRouter></AppThemeProvider></Provider>));
  mounted = true;
};
const renderForAction = async () => { await render(); fixture.pull.mockClear(); };
const chat = () => useAssistantChatStore.getState();
const form = () => container.querySelector<HTMLFormElement>(COMPOSER)!;
const type = async (value: string) => {
  const input = container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = () => act(async () => form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
const button = (label: string, scope: ParentNode = container) => {
  const found = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent === label || item.getAttribute("aria-label") === label);
  if (!found) throw new Error(`Missing chat control: ${label}`);
  return found;
};
const openReset = () => act(async () => button(CLEAR).click());
const confirmReset = () => button(CLEAR, document.querySelector('[role="dialog"]')!);
const leaveChatWindow = () => act(async () => window.dispatchEvent(new Event("blur")));
const returnToChatWindow = () => act(async () => {
  window.dispatchEvent(new Event("focus")); document.dispatchEvent(new Event("visibilitychange"));
});
const changeOwner = async () => {
  setCachedRemoteStateOwner(SECOND_OWNER);
  await act(async () => store.dispatch(setCredentials({ user: { ...user, id: SECOND_OWNER, name: "Second QA", email: "chat-b@example.test" },
    syncMode: REMOTE_CLOUD, syncOutbox: store.getState().auth.syncOutbox })));
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.language = "en";
  useAssistantChatStore.getState().resetConversationState();
  fixture.history.mockResolvedValue([]); fixture.clear.mockResolvedValue(true); fixture.save.mockResolvedValue(false);
  fixture.fallback.mockReturnValue({ text: GUIDANCE, mode: "guided", followUpQuestionIds: [] });
  clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(user.id);
  store = createStore(); store.dispatch(setCredentials({ user, syncMode: REMOTE_CLOUD, syncOutbox: store.getState().auth.syncOutbox }));
  fixture.pull.mockImplementation(async () => ({ ...snapshot(), water: store.getState().water }));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container); mounted = false;
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); useAssistantChatStore.getState().resetConversationState(); vi.resetAllMocks(); vi.unstubAllGlobals();
  clearSyncOutbox(); clearCachedRemoteState(); setCachedRemoteStateOwner(null);
  vi.restoreAllMocks();
});

describe("assistant chat request ownership and confirmation", () => {
  it("loads canonical history once on entry", async () => {
    await render(); expect(chat().historyReady).toBe(true);
    expect(fixture.history).toHaveBeenCalledOnce();
  });

  it("loads current canonical context before accepting a new message", async () => {
    const pending = deferred<AppSnapshot>(); fixture.pull.mockReturnValueOnce(pending.promise);
    fixture.ask.mockResolvedValueOnce(response());
    await render(); await type(QUESTION); await submit();
    expect(fixture.ask).not.toHaveBeenCalled();
    await act(async () => pending.resolve(snapshot()));
    await submit();
    expect(fixture.ask).toHaveBeenCalledWith(expect.objectContaining({ context: expect.objectContaining({ waterConsumedMl: 750 }) }));
  });

  it("recovers entry data without claiming that an action was confirmed", async () => {
    fixture.pull.mockResolvedValueOnce(null); await render();
    expect(container.textContent).toContain(CONTEXT_NOTICE);
    expect(container.textContent).not.toContain(CONFIRMED_NOTICE);
    await type(NEXT_DRAFT); await submit(); expect(fixture.ask).not.toHaveBeenCalled();
    fixture.pull.mockResolvedValueOnce(snapshot());
    await act(async () => button(REFRESH_DATA).click());
    expect(container.textContent).not.toContain(CONTEXT_NOTICE);
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
    expect(store.getState().water.consumedMl).toBe(750);
  });

  it("reloads history and context once on return while preserving the unsent draft", async () => {
    await render(); await type(NEXT_DRAFT); await leaveChatWindow();
    fixture.history.mockResolvedValueOnce([historyMessage(SECOND_HISTORY)]); fixture.pull.mockResolvedValueOnce(snapshot());
    await returnToChatWindow();
    expect(fixture.history).toHaveBeenCalledTimes(2); expect(fixture.pull).toHaveBeenCalledTimes(2);
    expect(chat().messages.at(-1)?.text).toBe(SECOND_HISTORY);
    expect(store.getState().water.consumedMl).toBe(750);
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
    await returnToChatWindow();
    expect(fixture.history).toHaveBeenCalledTimes(2); expect(fixture.pull).toHaveBeenCalledTimes(2);
  });

  it("defers return refresh until the active command finishes without sending it twice", async () => {
    const pending = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValueOnce(pending.promise);
    await render(); await type(QUESTION); await submit(); await leaveChatWindow(); await returnToChatWindow();
    expect(fixture.history).toHaveBeenCalledOnce(); expect(fixture.pull).toHaveBeenCalledOnce();
    fixture.history.mockResolvedValueOnce([historyMessage(ANSWER)]); fixture.pull.mockResolvedValueOnce(snapshot());
    await act(async () => pending.resolve(response()));
    expect(fixture.history).toHaveBeenCalledTimes(2); expect(fixture.pull).toHaveBeenCalledTimes(2);
    expect(fixture.ask).toHaveBeenCalledOnce(); expect(store.getState().water.consumedMl).toBe(750);
  });

  it("keeps a return refresh queued until the initial data read has settled", async () => {
    const pending = deferred<AppSnapshot>(); fixture.pull.mockReturnValueOnce(pending.promise);
    await render(); await type(NEXT_DRAFT); await leaveChatWindow(); await returnToChatWindow();
    expect(fixture.pull).toHaveBeenCalledOnce();
    fixture.pull.mockResolvedValueOnce(snapshot());
    await act(async () => pending.resolve({ ...snapshot(), water: store.getState().water }));
    expect(fixture.pull).toHaveBeenCalledTimes(2); expect(fixture.history).toHaveBeenCalledTimes(2);
    expect(button("Ask").disabled).toBe(false); expect(fixture.ask).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
  });

  it("creates the welcome reply from the newly restored profile rather than its old defaults", async () => {
    fixture.pull.mockResolvedValueOnce({ ...snapshot(), profile: { ...store.getState().profile, dailyCalories: 2100 } });
    await render();
    expect(chat().messages.at(-1)?.text).toContain("0/2100 kcal");
    expect(chat().messages.at(-1)?.text).not.toContain("0/0 kcal");
  });

  it("keeps cached history visible when the return history read fails", async () => {
    fixture.history.mockResolvedValueOnce([historyMessage(PRIVATE_HISTORY)]); await render(); await type(NEXT_DRAFT);
    await leaveChatWindow(); fixture.history.mockRejectedValueOnce(new Error(HISTORY_OUTAGE));
    await returnToChatWindow();
    expect(container.textContent).toContain(PRIVATE_HISTORY);
    expect(container.textContent).toContain("Could not load the conversation");
    expect(button("Ask").disabled).toBe(true);
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
    fixture.history.mockResolvedValueOnce([historyMessage(SECOND_HISTORY)]);
    await act(async () => button("Retry").click());
    expect(container.textContent).toContain(SECOND_HISTORY); expect(button("Ask").disabled).toBe(false);
    expect(fixture.pull).toHaveBeenCalledTimes(2);
  });

  it("keeps returned history but blocks stale-context commands until the data read is retried", async () => {
    await render(); await type(NEXT_DRAFT); await leaveChatWindow();
    fixture.pull.mockResolvedValueOnce(null); fixture.history.mockResolvedValueOnce([historyMessage(SECOND_HISTORY)]);
    await returnToChatWindow();
    expect(container.textContent).toContain(SECOND_HISTORY); expect(container.textContent).toContain(CONTEXT_NOTICE);
    await submit(); expect(fixture.ask).not.toHaveBeenCalled();
    fixture.pull.mockResolvedValueOnce(snapshot()); await act(async () => button(REFRESH_DATA).click());
    expect(button("Ask").disabled).toBe(false); expect(fixture.history).toHaveBeenCalledTimes(2);
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
  });

  it("waits until visible and coalesces visibility and focus into one return refresh", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await render(); visibility.mockReturnValue("hidden");
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); window.dispatchEvent(new Event("focus")); });
    expect(fixture.pull).toHaveBeenCalledOnce(); expect(fixture.history).toHaveBeenCalledOnce();
    visibility.mockReturnValue("visible"); await returnToChatWindow();
    expect(fixture.pull).toHaveBeenCalledTimes(2); expect(fixture.history).toHaveBeenCalledTimes(2);
  });

  it("does not consume the draft on an immediate submit in the same return event", async () => {
    await render(); await type(NEXT_DRAFT); await leaveChatWindow();
    await act(async () => { window.dispatchEvent(new Event("focus")); form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
    expect(fixture.ask).not.toHaveBeenCalled();
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
  });

  it("defers return refresh until history deletion has been confirmed", async () => {
    const pending = deferred<boolean>(); fixture.clear.mockReturnValueOnce(pending.promise);
    await render(); await openReset(); await act(async () => confirmReset().click());
    await leaveChatWindow(); await returnToChatWindow(); expect(fixture.history).toHaveBeenCalledOnce();
    fixture.history.mockResolvedValueOnce([]); await act(async () => pending.resolve(true));
    expect(fixture.clear).toHaveBeenCalledOnce(); expect(fixture.history).toHaveBeenCalledTimes(2);
    expect(fixture.pull).toHaveBeenCalledTimes(2);
  });

  it("does not hydrate another owner from a late entry read", async () => {
    const pending = deferred<AppSnapshot>(); fixture.pull.mockReturnValueOnce(pending.promise);
    await render(); await changeOwner(); const otherHistory = chat().messages;
    await act(async () => pending.resolve(snapshot()));
    expect(chat().messages).toBe(otherHistory); expect(store.getState().water.consumedMl).toBe(0);
    expect(container.textContent).not.toContain(CONTEXT_NOTICE);
  });

  it("removes return listeners after leaving the chat", async () => {
    await render(); await act(async () => root.unmount()); mounted = false;
    await leaveChatWindow(); await returnToChatWindow();
    expect(fixture.pull).toHaveBeenCalledOnce(); expect(fixture.history).toHaveBeenCalledOnce();
  });

  it.each([
    { language: "uk" as const, notice: "Не вдалося оновити поточні дані", retry: "Оновити дані" },
    { language: "pl" as const, notice: "Nie udało się odświeżyć bieżących danych", retry: "Odśwież dane" },
  ])("localizes entry recovery without action-success wording in $language", async ({ language, notice, retry }) => {
    fixture.language = language; fixture.pull.mockResolvedValueOnce(null); await render();
    expect(container.textContent).toContain(notice); expect(button(retry).disabled).toBe(false);
    fixture.pull.mockResolvedValueOnce(snapshot()); await act(async () => button(retry).click());
    expect(container.textContent).not.toContain(notice);
  });

  it.each([
    WATER_ADDED, "meal_added", "favorite_saved", "recipe_created", "weight_logged", "symptom_logged",
  ])("refreshes canonical %s data after a confirmed receipt without repeating the action", async (resultType) => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction(resultType)]));
    await renderForAction();
    fixture.pull.mockResolvedValueOnce(snapshot());
    await type(QUESTION); await submit();
    expect(fixture.pull).toHaveBeenCalledWith(expect.objectContaining({
      scope: expect.objectContaining({ expectedUserId: user.id }), cacheResult: false }));
    expect(store.getState().water.consumedMl).toBe(750);
    expect(fixture.ask).toHaveBeenCalledOnce();
    expect(fixture.fallback).not.toHaveBeenCalled();
    expect(chat().messages.at(-1)?.actions?.[0]?.receipt?.resultType).toBe(resultType);
  });

  it("does not refresh snapshots for plain answers, failed receipts or reminder-only results", async () => {
    const failed = mutationAction(); failed.receipt = { ...failed.receipt!, confirmed: false, status: "failed" };
    fixture.ask.mockResolvedValueOnce(response()).mockResolvedValueOnce(response(ANSWER, [failed]))
      .mockResolvedValueOnce(response(ANSWER, [mutationAction("reminder_created")]))
      .mockResolvedValueOnce(response(ANSWER, [mutationAction("day_status")]));
    await renderForAction();
    for (let index = 0; index < 4; index += 1) { await type(QUESTION); await submit(); }
    expect(fixture.ask).toHaveBeenCalledTimes(4);
    expect(fixture.pull).not.toHaveBeenCalled();
  });

  it("keeps confirmed actions visible and retries only the read after a refresh failure", async () => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction()]));
    await renderForAction(); fixture.pull.mockResolvedValueOnce(null);
    await type(QUESTION); await submit();
    expect(chat().messages.at(-1)?.text).toBe(ANSWER);
    expect(container.textContent).toContain(CONFIRMED_NOTICE);
    expect(fixture.fallback).not.toHaveBeenCalled();
    await type(NEXT_DRAFT); await submit();
    expect(fixture.ask).toHaveBeenCalledOnce();
    const pending = deferred<AppSnapshot>(); fixture.pull.mockReturnValueOnce(pending.promise);
    await act(async () => { const retry = button(REFRESH_DATA); retry.click(); retry.click(); });
    expect(fixture.pull).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve(snapshot()));
    expect(store.getState().water.consumedMl).toBe(750);
    expect(fixture.ask).toHaveBeenCalledOnce();
    expect(container.textContent).not.toContain(CONFIRMED_NOTICE);
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
    expect(button("Ask").disabled).toBe(false);
  });

  it("does not hydrate another account when the confirmed action refresh finishes late", async () => {
    const pending = deferred<AppSnapshot>();
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction()]));
    await renderForAction(); fixture.pull.mockReturnValueOnce(pending.promise);
    await type(QUESTION); await submit(); await changeOwner();
    expect(fixture.pull).toHaveBeenCalledTimes(2);
    await act(async () => pending.resolve(snapshot()));
    expect(store.getState().water.consumedMl).toBe(0);
    expect(chat().messages.some((message) => message.text === ANSWER)).toBe(false);
    expect(container.textContent).not.toContain(REFRESH_DATA);
  });

  it.each([
    [WATER_ADDED, "water"], ["meal_added", "meal"], ["favorite_saved", "meal"],
    ["recipe_created", "meal"], ["weight_logged", "profile"], ["symptom_logged", "profile"],
  ])("rejects %s refresh when the affected %s slice is missing", async (resultType, slice) => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction(resultType)]));
    await renderForAction();
    fixture.pull.mockResolvedValueOnce(slice === "water" ? { ...snapshot(), water: null } :
      slice === "meal" ? { ...snapshot(), meal: null } : { ...snapshot(), profile: null });
    await type(QUESTION); await submit();
    expect(container.textContent).toContain(CONFIRMED_NOTICE);
    expect(store.getState().water.consumedMl).toBe(0);
  });

  it("refreshes a compound action once and requires every affected slice", async () => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction(), mutationAction("meal_added"), mutationAction()]));
    await renderForAction();
    fixture.pull.mockResolvedValueOnce({ ...snapshot(), meal: null });
    await type(QUESTION); await submit();
    expect(fixture.pull).toHaveBeenCalledOnce();
    expect(container.textContent).toContain(CONFIRMED_NOTICE);
    expect(store.getState().water.consumedMl).toBe(0);
  });

  it("refreshes successful legacy actions without receipts", async () => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [{ ...mutationAction(), receipt: null }]));
    await renderForAction();
    fixture.pull.mockResolvedValueOnce(snapshot());
    await type(QUESTION); await submit();
    expect(store.getState().water.consumedMl).toBe(750);
    expect(fixture.pull).toHaveBeenCalledOnce();
  });

  it("preserves a concurrent diary edit and offers a read-only retry", async () => {
    const pending = deferred<AppSnapshot>();
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction()]));
    await renderForAction(); const old = snapshot(); fixture.pull.mockReturnValueOnce(pending.promise);
    await type(QUESTION); await submit();
    await act(async () => store.dispatch(replaceMealState({ ...store.getState().meal,
      templates: [{ id: TEMPLATE_ID, name: "Saved meanwhile", mealType: "lunch", items: [], createdAt: old.updatedAt! }] })));
    await act(async () => pending.resolve(old));
    expect(store.getState().meal.templates[0]?.id).toBe(TEMPLATE_ID);
    expect(store.getState().water.consumedMl).toBe(0);
    fixture.pull.mockResolvedValueOnce(snapshot());
    await act(async () => button(REFRESH_DATA).click());
    expect(store.getState().meal.templates[0]?.id).toBe(TEMPLATE_ID);
    expect(store.getState().water.consumedMl).toBe(750);
    expect(fixture.ask).toHaveBeenCalledOnce();
  });

  it.each([
    { language: "uk" as const, retry: "Оновити дані", notice: "Дію підтверджено" },
    { language: "pl" as const, retry: "Odśwież dane", notice: "Działanie zostało potwierdzone" },
  ])("localizes confirmed-action refresh recovery in $language", async ({ language, retry, notice }) => {
    fixture.language = language;
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [mutationAction()]));
    await renderForAction(); fixture.pull.mockResolvedValueOnce(null);
    await type(QUESTION); await submit();
    expect(container.textContent).toContain(notice);
    expect(button(retry).disabled).toBe(false);
    expect(chat().messages.at(-1)?.text).toBe(ANSWER);
  });

  it("blocks double form submission before disabled state is committed", async () => {
    const pending = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValue(pending.promise);
    await render(); await type(QUESTION);
    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fixture.ask).toHaveBeenCalledOnce();
    expect(chat().messages.filter((message) => message.role === "user")).toHaveLength(1);
    expect(chat().messages.some((message) => message.text === ANSWER)).toBe(false);
    await act(async () => pending.resolve(response()));
    expect(chat().messages.filter((message) => message.text === ANSWER)).toHaveLength(1);
  });

  it("does not mix form submission with a simultaneous quick action", async () => {
    const pending = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValue(pending.promise);
    await render(); await type(QUESTION);
    const quick = [...container.querySelectorAll<HTMLElement>('[role="button"]')].find((item) => item.textContent === "What about water?")!;
    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      quick.click();
    });
    expect(fixture.ask).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(response()));
  });

  it("ignores a late reply and navigation after leaving the screen", async () => {
    const pending = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValueOnce(pending.promise);
    await render(); await type(QUESTION); await submit();
    await act(async () => root.unmount()); mounted = false;
    const before = chat().messages;
    await act(async () => pending.resolve(response(PRIVATE_ANSWER, [navigationAction])));
    expect(chat().messages).toBe(before);
  });

  it("allows the new owner to chat while the previous owner's response is pending", async () => {
    const old = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValueOnce(old.promise);
    await render(); await type(QUESTION); await submit();
    fixture.history.mockResolvedValue([historyMessage(SECOND_HISTORY)]);
    await changeOwner();
    await type("Second-owner question");
    expect(button("Ask").disabled).toBe(false);
    fixture.ask.mockResolvedValueOnce(response("Second-owner answer")); await submit();
    await act(async () => old.resolve(response(PRIVATE_ANSWER, [navigationAction])));
    expect(chat().activeUserId).toBe(SECOND_OWNER);
    expect(chat().messages.some((message) => message.text === PRIVATE_ANSWER)).toBe(false);
    expect(chat().messages.some((message) => message.text === "Second-owner answer")).toBe(true);
    expect(container.querySelector("output")?.textContent).toBe(CHAT_ROUTE);
  });

  it("does not inject an old request fallback into another owner's chat", async () => {
    const old = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValueOnce(old.promise);
    await render(); await type(QUESTION); await submit(); await changeOwner();
    const before = chat().messages;
    await act(async () => old.reject(new Error("Old private failure")));
    expect(chat().messages).toBe(before);
    expect(fixture.fallback).not.toHaveBeenCalled();
  });

  it("keeps messages when history deletion is not confirmed", async () => {
    fixture.history.mockResolvedValue([historyMessage(PRIVATE_HISTORY)]); fixture.clear.mockResolvedValueOnce(false);
    await render(); await openReset(); await act(async () => confirmReset().click());
    expect(chat().messages.some((message) => message.text === PRIVATE_HISTORY)).toBe(true);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

  it("blocks repeated confirmation of history deletion", async () => {
    const pending = deferred<boolean>(); fixture.clear.mockReturnValue(pending.promise);
    await render(); await openReset(); const confirm = confirmReset();
    await act(async () => { confirm.click(); confirm.click(); });
    expect(fixture.clear).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(true));
  });

  it("does not reset another owner's history after an old deletion finishes", async () => {
    const pending = deferred<boolean>(); fixture.clear.mockReturnValueOnce(pending.promise);
    await render(); await openReset(); await act(async () => confirmReset().click());
    fixture.history.mockResolvedValue([historyMessage(SECOND_HISTORY)]); await changeOwner();
    await act(async () => pending.resolve(true));
    expect(chat().messages.some((message) => message.text === SECOND_HISTORY)).toBe(true);
  });

  it.each([
    { language: "en" as const, retry: "Retry", error: "Could not load the conversation." },
    { language: "uk" as const, retry: "Повторити", error: "Не вдалося завантажити розмову." },
    { language: "pl" as const, retry: "Ponów", error: "Nie udało się wczytać rozmowy." },
  ])("keeps history failure explicit and retries before enabling chat in $language", async ({ language, retry, error }) => {
    fixture.language = language;
    fixture.history.mockRejectedValue(new Error(HISTORY_OUTAGE));
    await render();
    expect(chat().historyReady).toBe(false);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
    expect(container.textContent).toContain(error);
    expect(container.querySelector('[role="log"]')?.getAttribute("aria-busy")).toBe("false");
    expect(container.textContent).not.toContain(HISTORY_OUTAGE);
    fixture.history.mockResolvedValue([historyMessage(PRIVATE_HISTORY)]);
    await act(async () => button(retry).click());
    expect(chat().historyReady).toBe(true);
    expect(chat().messages.some((message) => message.text === PRIVATE_HISTORY)).toBe(true);
  });

  it("reloads history on re-entry instead of assuming the cached transcript is current", async () => {
    await render(); await act(async () => root.unmount()); mounted = false;
    fixture.history.mockClear(); fixture.history.mockResolvedValue([historyMessage("Updated canonical history")]);
    root = createRoot(container); await render();
    expect(fixture.history).toHaveBeenCalledOnce();
    expect(chat().messages.some((message) => message.text === "Updated canonical history")).toBe(true);
  });

  it("retains a new draft typed while a request is pending", async () => {
    const pending = deferred<AssistantRuntimeResponse>(); fixture.ask.mockReturnValueOnce(pending.promise);
    await render(); await type(QUESTION); await submit(); await type(NEXT_DRAFT);
    await act(async () => pending.resolve(response()));
    expect(container.querySelector<HTMLTextAreaElement>(COMPOSER_INPUT)?.value).toBe(NEXT_DRAFT);
  });

  it("shows guidance rather than confirmed actions when a request fails", async () => {
    fixture.ask.mockRejectedValueOnce(new Error("Private provider failure"));
    await render(); await type(QUESTION); await submit();
    expect(chat().messages.at(-1)?.text).toBe(GUIDANCE);
    expect(chat().messages.at(-1)?.actions).toBeUndefined();
    expect(container.textContent).not.toContain("Private provider failure");
    expect(button("Ask").disabled).toBe(true);
    await type("Another question"); expect(button("Ask").disabled).toBe(false);
  });

  it("retains confirmed internal navigation handoffs", async () => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [navigationAction]));
    await render(); await type(QUESTION); await submit();
    expect(container.querySelector("output")?.textContent).toBe(PHOTO_ROUTE);
  });

  it("retains existing successful legacy handoffs without a receipt", async () => {
    fixture.ask.mockResolvedValueOnce(response(ANSWER, [{ ...navigationAction, receipt: null, targetRoute: PHOTO_ROUTE }]));
    await render(); await type(QUESTION); await submit();
    expect(container.querySelector("output")?.textContent).toBe(PHOTO_ROUTE);
  });

  it("does not navigate on a failed receipt even when legacy action fields claim success", async () => {
    fixture.ask.mockResolvedValueOnce(response("Action was not confirmed", [{ ...navigationAction, targetRoute: PHOTO_ROUTE,
      receipt: { ...navigationAction.receipt!, confirmed: false, status: "failed" } }]));
    await render(); await type(QUESTION); await submit();
    expect(container.querySelector("output")?.textContent).toBe(CHAT_ROUTE);
  });

  it("does not send a question while a history reset is in progress", async () => {
    const pending = deferred<boolean>(); fixture.clear.mockReturnValueOnce(pending.promise);
    await render(); await type(QUESTION); await openReset();
    await act(async () => {
      confirmReset().click();
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fixture.ask).not.toHaveBeenCalled();
    await act(async () => pending.resolve(true));
  });
});
