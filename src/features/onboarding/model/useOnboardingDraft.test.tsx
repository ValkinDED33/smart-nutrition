// @vitest-environment jsdom
import { act, StrictMode, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider, useSelector } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import profileReducer, { normalizeProfileState } from "@features/profile/profileSlice";
import authReducer from "@features/auth/authSlice";
import type { RootState } from "@app/store";
import { syncRemoteProfileState, pullRemoteAppSnapshot, type RemoteSyncResult } from "@shared/api/auth";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { clearSyncOutbox } from "@shared/lib/syncOutbox";
import { useOnboardingDraft } from "./useOnboardingDraft";

const SAVED_DRAFT_TIMESTAMP = "2026-11-17T12:00:00.000Z";

vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(), syncRemoteProfileState: vi.fn(), pullRemoteAppSnapshot: vi.fn() }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
let root: Root, container: HTMLDivElement;
let controller: ReturnType<typeof useOnboardingDraft>;
const user = { id: "draft-a", name: "Existing name", email: "draft-a@example.test", role: "USER" as const, age: 30, weight: 70, height: 175, gender: "male" as const, goal: "maintain" as const, activity: "moderate" as const };
const createStore = () => configureStore({ reducer: { profile: profileReducer, auth: authReducer }, preloadedState: {
  profile: normalizeProfileState({}), auth: { ...authReducer(undefined, { type: "init" }), user, isAuthenticated: true, syncMode: "remote-cloud" as const },
} });
let store: ReturnType<typeof createStore>;
const Harness = () => {
  const profile = useSelector((state: RootState) => state.profile);
  const current = useOnboardingDraft(user.id, profile, "name", "en");
  useLayoutEffect(() => { controller = current; }, [current]);
  return <output>{current.status}:{String(current.invalidInput)}</output>;
};
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  clearCachedRemoteState(); clearSyncOutbox();
  setCachedRemoteStateOwner(user.id);
  store = createStore();
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  vi.mocked(syncRemoteProfileState).mockImplementation(async (profile) => ({ ok: true, profile, meta: { updatedAt: new Date().toISOString() } }));
  await act(async () => root.render(<Provider store={store}><Harness /></Provider>));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const deferred = () => {
  let resolve!: (value: RemoteSyncResult) => void;
  const promise = new Promise<RemoteSyncResult>((done) => { resolve = done; });
  return { promise, resolve };
};

describe("serialized canonical onboarding draft saves", () => {
  it("does not write defaults before the user edits or change finalized personalization", async () => {
    expect(syncRemoteProfileState).not.toHaveBeenCalled();
    const before = store.getState();
    await act(async () => controller.edit({ gender: "female", womenHealthMode: "pregnant", pregnancyWeek: 12, name: "Private draft", personality: "scientific" }));
    expect(container.textContent).toBe("saved:false");
    const after = store.getState();
    expect(after.auth.user).toEqual(before.auth.user);
    expect(after.profile.assistant).toEqual(before.profile.assistant);
    expect(after.profile.womenHealth).toEqual(before.profile.womenHealth);
    expect(after.profile.onboardingDraft?.answers).toMatchObject({ name: "Private draft", pregnancyWeek: 12, personality: "scientific" });
  });

  it("restores a draft on another route in StrictMode without starting an abortable mount write", async () => {
    await act(async () => root.unmount());
    store = createStore();
    store.dispatch({ type: "profile/replaceProfileState", payload: normalizeProfileState({ onboardingDraft: {
      ownerUserId: user.id, step: "age", updatedAt: SAVED_DRAFT_TIMESTAMP, answers: { name: "Restored" },
    } }) });
    root = createRoot(container);
    await act(async () => root.render(<StrictMode><Provider store={store}><Harness /></Provider></StrictMode>));
    expect(syncRemoteProfileState).not.toHaveBeenCalled();
    expect(controller.status).toBe("saved");
    await act(async () => controller.edit({ name: "Updated after restore" }));
    expect(controller.status).toBe("saved");
  });

  it("keeps one write in flight and does not mark an older acknowledged edit as Saved", async () => {
    const first = deferred(), second = deferred();
    vi.mocked(syncRemoteProfileState).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await act(async () => { controller.edit({ name: "First" }); controller.edit({ name: "Latest", supportNote: "Gentle support" }); });
    expect(syncRemoteProfileState).toHaveBeenCalledTimes(1);
    expect(controller.status).toBe("saving");
    const firstPayload = vi.mocked(syncRemoteProfileState).mock.calls[0]![0];
    await act(async () => first.resolve({ ok: true, profile: firstPayload }));
    expect(syncRemoteProfileState).toHaveBeenCalledTimes(2);
    expect(controller.status).toBe("saving");
    const secondPayload = vi.mocked(syncRemoteProfileState).mock.calls[1]![0];
    await act(async () => second.resolve({ ok: true, profile: secondPayload }));
    expect(controller.status).toBe("saved");
    expect(store.getState().profile.onboardingDraft?.answers).toMatchObject({ name: "Latest", supportNote: "Gentle support" });
  });

  it("retains failed answers, warns before unload, and retries the same pending intent", async () => {
    vi.mocked(syncRemoteProfileState).mockResolvedValueOnce({ ok: false, code: "STATE_SYNC_UNAVAILABLE" });
    await act(async () => controller.edit({ name: "Keep my answer" }));
    expect(controller.status).toBe("error");
    const blocked = new Event("beforeunload", { cancelable: true });
    expect(window.dispatchEvent(blocked)).toBe(false);
    await act(async () => controller.retry());
    expect(controller.status).toBe("saved");
    expect(store.getState().profile.onboardingDraft?.answers.name).toBe("Keep my answer");
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
  });

  it("blocks completion for invalid transient input without saving a fallback number", async () => {
    await act(async () => controller.reportValidity("age", false));
    expect(controller.invalidInput).toBe(true);
    await act(async () => { await expect(controller.prepareCompletion()).rejects.toThrow("unsaved"); });
    expect(syncRemoteProfileState).not.toHaveBeenCalled();
    await act(async () => { controller.reportValidity("age", true); controller.edit({ age: 32 }); });
    expect(store.getState().profile.onboardingDraft?.answers.age).toBe(32);
  });

  it("waits for the final pending write before completion and pauses further draft writes", async () => {
    const pending = deferred(); vi.mocked(syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    await act(async () => controller.edit({ name: "Before finish" }));
    let finished = false;
    const preparing = controller.prepareCompletion().then(() => { finished = true; });
    expect(finished).toBe(false);
    await act(async () => pending.resolve({ ok: true, profile: vi.mocked(syncRemoteProfileState).mock.calls[0]![0] }));
    await preparing; expect(finished).toBe(true);
    await act(async () => controller.edit({ name: "Must not restart" }));
    expect(syncRemoteProfileState).toHaveBeenCalledTimes(1);
  });

  it("rejects a late response after the active account changes without mutating its state", async () => {
    const pending = deferred(); vi.mocked(syncRemoteProfileState).mockReturnValueOnce(pending.promise);
    await act(async () => controller.edit({ name: "Account A private answer" }));
    const before = store.getState(); setCachedRemoteStateOwner("draft-b");
    await act(async () => pending.resolve({ ok: true, profile: vi.mocked(syncRemoteProfileState).mock.calls[0]![0] }));
    expect(store.getState()).toEqual(before);
    expect(store.getState().profile.onboardingDraft).toBeNull();
  });

  it("rebases only edited answers and does not resurrect a completed questionnaire", async () => {
    const completed = normalizeProfileState({ assistant: { onboarding: { completedAt: SAVED_DRAFT_TIMESTAMP } } });
    vi.mocked(syncRemoteProfileState).mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    vi.mocked(pullRemoteAppSnapshot).mockResolvedValueOnce({ profile: completed, updatedAt: SAVED_DRAFT_TIMESTAMP } as Awaited<ReturnType<typeof pullRemoteAppSnapshot>>);
    await act(async () => controller.edit({ name: "Stale edit" }));
    expect(vi.mocked(syncRemoteProfileState).mock.calls[1]![0]).toMatchObject({ onboardingDraft: null });
    expect(store.getState().profile.assistant.onboarding.completedAt).toBeTruthy();
    expect(store.getState().profile.onboardingDraft).toBeNull();
  });

  it("preserves another session's answers and unrelated female context when replaying one edit", async () => {
    const fresh = normalizeProfileState({ womenHealth: { mode: "pregnant", notes: "Existing confirmed context" }, onboardingDraft: {
      ownerUserId: user.id, step: "age", updatedAt: SAVED_DRAFT_TIMESTAMP, answers: { age: 33, supportNote: "Other session" },
    } });
    vi.mocked(syncRemoteProfileState).mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    vi.mocked(pullRemoteAppSnapshot).mockResolvedValueOnce({ profile: fresh, updatedAt: SAVED_DRAFT_TIMESTAMP } as Awaited<ReturnType<typeof pullRemoteAppSnapshot>>);
    await act(async () => controller.edit({ name: "Only my changed field" }));
    expect(controller.status).toBe("saved");
    expect(store.getState().profile.onboardingDraft?.answers).toMatchObject({ name: "Only my changed field", age: 33, supportNote: "Other session" });
    expect(store.getState().profile.womenHealth).toEqual(fresh.womenHealth);
  });

  it("does not write private questionnaire answers to browser durable storage", async () => {
    const persisted = vi.spyOn(Storage.prototype, "setItem");
    await act(async () => controller.edit({ name: "Private answer", pregnancyWeek: 16, womenHealthNotes: "Private note" }));
    expect(controller.status).toBe("saved");
    expect(persisted).not.toHaveBeenCalled();
    persisted.mockRestore();
  });
});
