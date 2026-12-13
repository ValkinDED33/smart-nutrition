// @vitest-environment jsdom
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { hydrateSyncOutbox, setCredentials } from "@features/auth/authSlice";
import profileReducer, { normalizeProfileState, replaceProfileState, setAssistantCustomization } from "./profileSlice";
import { useProfileCloudAction } from "./useProfileCloudAction";
import { clearSyncOutbox, enqueueSyncOutbox, getSyncOutboxMeta } from "@shared/lib/syncOutbox";
import { clearCachedRemoteState, setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import type { RemoteSyncResult } from "@shared/api/authRemote";

const api = vi.hoisted(() => ({ profile: vi.fn(), combined: vi.fn() }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(), syncRemoteProfileState: api.profile, syncRemoteProfileWithUser: api.combined }));
const OWNER = "profile-hook-a";
const OTHER = "profile-hook-b";
const user = { id: OWNER, name: "QA", email: "qa@example.test", age: 30, weight: 70, height: 175,
  gender: "male", activity: "moderate", goal: "maintain", role: "USER" } as const;
const SAVED = "2026-12-13T10:00:00Z";
const confirmed = normalizeProfileState({ dailyCalories: 2345 });
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer } });
type Controller = ReturnType<typeof useProfileCloudAction>;
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>, controller: Controller;
const Harness = () => {
  const action = useProfileCloudAction({ saveFailed: "Save failed", saveInProgress: "Save in progress" });
  useLayoutEffect(() => { controller = action; }, [action]);
  return <output>{action.error}</output>;
};
const operations = [
  { name: "action", run: () => controller.runProfileAction(setAssistantCustomization({ name: "QA helper" })) },
  { name: "profile", run: () => controller.runProfileStateSave(normalizeProfileState({ dailyCalories: 2222 })) },
  { name: "combined", run: () => controller.runProfileAndUserSave(user, normalizeProfileState({ dailyCalories: 2222 })) },
];
beforeEach(async () => {
  vi.resetAllMocks(); clearCachedRemoteState(); setCachedRemoteStateOwner(OWNER); clearSyncOutbox();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); store = createStore();
  store.dispatch(setCredentials({ user, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
  api.profile.mockResolvedValue({ ok: true, profile: confirmed, meta: { updatedAt: SAVED } });
  api.combined.mockResolvedValue({ ok: true, user, profile: confirmed, meta: { updatedAt: SAVED } });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<Provider store={store}><Harness /></Provider>));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); setCachedRemoteStateOwner(null); clearCachedRemoteState(); clearSyncOutbox(); });
const deferred = () => {
  let resolve!: (value: RemoteSyncResult & { user?: typeof user }) => void;
  const promise = new Promise<RemoteSyncResult & { user?: typeof user }>((done) => { resolve = done; });
  return { promise, resolve };
};

describe("profile UI actions keep their originating session", () => {
  it.each(operations)("applies only the confirmed profile for $name with a default owner scope", async ({ name, run }) => {
    await act(async () => { await run(); });
    expect(store.getState().profile).toEqual(confirmed); expect(controller.error).toBeNull(); expect(controller.saving).toBe(false);
    const calls = name === "combined" ? api.combined.mock.calls : api.profile.mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]!.at(-1)).toMatchObject({ expectedUserId: OWNER });
  });

  it.each(operations.flatMap((operation) => ["success", "failure"].flatMap((outcome) => [false, true].map((relogin) => ({ ...operation, outcome, relogin }))) ))(
    "ignores old $name $outcome after session replacement (relogin=$relogin)", async ({ name, run, outcome, relogin }) => {
      const pending = deferred();
      if (name === "combined") api.combined.mockReturnValueOnce(pending.promise); else api.profile.mockReturnValueOnce(pending.promise);
      let task!: Promise<unknown>;
      await act(async () => { task = run().then(() => null, (error: unknown) => error); });
      const nextId = relogin ? OWNER : OTHER;
      await act(async () => {
        setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(nextId);
        store.dispatch(setCredentials({ user: { ...user, id: nextId }, syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
        store.dispatch(replaceProfileState(normalizeProfileState({ dailyCalories: 3100 })));
      });
      const before = store.getState();
      await act(async () => pending.resolve(outcome === "success" ? { ok: true, user, profile: confirmed, meta: { updatedAt: SAVED } } : { ok: false, code: "STATE_SYNC_UNAVAILABLE" }));
      expect(await task).toBeInstanceOf(Error); expect(store.getState()).toEqual(before); expect(controller.error).toBeNull();
      await expect(run()).rejects.toThrow();
      expect(name === "combined" ? api.combined : api.profile).toHaveBeenCalledOnce();
    }
  );

  it("keeps one profile request in flight and confirms only its receipt", async () => {
    const pending = deferred(); api.profile.mockReturnValueOnce(pending.promise);
    let task!: ReturnType<Controller["runProfileStateSave"]>;
    await act(async () => { task = controller.runProfileStateSave(confirmed); });
    await act(async () => { expect(await controller.runProfileStateSave(confirmed)).toBeNull(); });
    expect(api.profile).toHaveBeenCalledOnce(); expect(controller.saving).toBe(true);
    await act(async () => { pending.resolve({ ok: true, profile: confirmed, meta: { updatedAt: SAVED } }); await task; });
    expect(controller.saving).toBe(false); expect(store.getState().profile).toEqual(confirmed);
  });

  it("confirms the profile without claiming pending food is synchronized", async () => {
    const outbox = enqueueSyncOutbox("Pending meal"); store.dispatch(hydrateSyncOutbox(outbox));
    await act(async () => { await controller.runProfileStateSave(confirmed); });
    expect(store.getState().profile).toEqual(confirmed); expect(controller.error).toBeNull();
    expect(store.getState().auth.syncStatus).toBe("error"); expect(getSyncOutboxMeta()).toEqual(outbox);
  });
});
