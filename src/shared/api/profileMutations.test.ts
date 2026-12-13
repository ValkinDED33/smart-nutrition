import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeProfileState } from "@features/profile/profileSlice";
import { createRemoteProfileSaveScope, pushRemoteProfileState, remoteAuthProvider, updateRemoteProfileWithState, type RemoteProfileSaveScope } from "./authRemote";
import { clearCachedRemoteState, readCachedRemoteMeta, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { removeClientStorageItem } from "@shared/lib/clientPersistence";

const OWNER = "profile-http-a";
const OTHER = "profile-http-b";
const BASE = "2026-12-13T10:00:00Z";
const SAVED = "2026-12-13T11:00:00Z";
const NEWER = "2026-12-13T12:00:00Z";
const profile = normalizeProfileState({ dailyCalories: 2100 });
const confirmed = normalizeProfileState({ dailyCalories: 2300 });
const user = { id: OWNER, name: "QA", email: "profile@example.test", age: 30, weight: 70, height: 175,
  gender: "male", activity: "moderate", goal: "maintain", role: "USER" } as const;
const initial = () => ({ profile, meal: { items: [] }, water: { consumedMl: 250 }, fridge: { items: [] }, community: null, updatedAt: BASE });
const receipt = () => ({ ok: true, user, profile: confirmed, meta: { updatedAt: SAVED, profileUpdatedAt: SAVED } });
const forms = [
  { name: "profile", run: (scope?: RemoteProfileSaveScope) => pushRemoteProfileState(profile, scope) },
  { name: "combined", run: (scope?: RemoteProfileSaveScope) => updateRemoteProfileWithState(user, profile, scope) },
];
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  clearCachedRemoteState();
  vi.stubGlobal("window", { location: { hostname: "localhost", origin: "http://localhost:5217" } });
  fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ user, snapshot: initial() })));
  vi.stubGlobal("fetch", fetchMock); await remoteAuthProvider.login(user.email, "synthetic-unit-fixture");
});
afterEach(() => {
  setCachedRemoteStateOwner(null); clearCachedRemoteState(); vi.unstubAllGlobals(); vi.restoreAllMocks();
  removeClientStorageItem("smart-nutrition.auth-session-hint"); removeClientStorageItem("smart-nutrition.remote-base-url");
});

describe("canonical owner-bound profile HTTP receipts", () => {
  it.each(forms)("caches the server's $name profile, not the submitted candidate", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(receipt())));
    expect((await run()).ok).toBe(true);
    expect(readCachedRemoteSnapshot()).toEqual({ ...initial(), profile: confirmed, updatedAt: SAVED, profileUpdatedAt: SAVED });
    const options = fetchMock.mock.calls[1]![1] as RequestInit;
    expect(JSON.parse(String(options.body))).toMatchObject({ expectedUserId: OWNER });
  });

  it.each(forms.flatMap((form) => [200, 401].map((status) => ({ ...form, status })) ))(
    "ignores a late $name response or refresh after an account switch (%s)", async ({ run, status }) => {
      let finish!: (value: Response) => void;
      fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
      const task = run(); setCachedRemoteStateOwner(OTHER);
      const next = { ...initial(), profile: { private: "Other owner" }, updatedAt: NEWER }; writeCachedRemoteSnapshot(next);
      finish(new Response(JSON.stringify(receipt()), { status }));
      expect((await task).ok).toBe(false); expect(readCachedRemoteSnapshot()).toEqual(next);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    }
  );

  it.each(forms)("rejects a $name receipt from a previous login of the same account", async ({ run }) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const task = run(); setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OWNER);
    finish(new Response(JSON.stringify(receipt())));
    expect((await task).ok).toBe(false); expect(readCachedRemoteSnapshot()).toEqual(initial());
  });

  it.each(forms)("does not replay $name after refresh restores a different user", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const next = { ...initial(), updatedAt: NEWER };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ user: { ...user, id: OTHER }, snapshot: next })));
    expect((await run()).ok).toBe(false); expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(readCachedRemoteSnapshot()).toEqual(next);
  });

  it.each(forms)("does not overwrite a newer accepted snapshot with $name", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(receipt())));
    const next = { ...initial(), updatedAt: NEWER }; writeCachedRemoteSnapshot(next);
    const result = await run(); expect(result.ok).toBe(false); expect(result.code).toBe("STATE_CONFLICT");
    expect(readCachedRemoteSnapshot()).toEqual(next); expect(readCachedRemoteMeta()?.updatedAt).toBe(NEWER);
  });

  it.each(forms.flatMap((form) => [
    { invalid: "missing profile", patch: { profile: undefined } },
    { invalid: "null profile", patch: { profile: null } },
    { invalid: "array profile", patch: { profile: [] } },
    { invalid: "missing version", patch: { meta: null } },
    { invalid: "invalid version", patch: { meta: { updatedAt: "not-a-version" } } },
    { invalid: "foreign draft", patch: { profile: { onboardingDraft: { ownerUserId: OTHER } } } },
  ].map((invalid) => ({ ...form, ...invalid })) ))(
    "does not cache or confirm $name with $invalid", async ({ run, patch }) => {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt(), ...patch })));
      const result = await run(); expect(result.ok).toBe(false); expect(result.code).toBe("STATE_SYNC_UNAVAILABLE");
      expect(readCachedRemoteSnapshot()).toEqual(initial()); expect(readCachedRemoteMeta()?.updatedAt).toBe(BASE);
    }
  );

  it.each(forms)("rejects an aborted $name scope before HTTP", async ({ run }) => {
    const controller = new AbortController(); const scope = createRemoteProfileSaveScope(OWNER, controller.signal); controller.abort();
    expect((await run(scope)).ok).toBe(false); expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects a combined response for the wrong user before touching either cache", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ...receipt(), user: { ...user, id: OTHER } })));
    expect((await updateRemoteProfileWithState(user, profile)).ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(initial()); expect(readCachedRemoteMeta()?.updatedAt).toBe(BASE);
  });
});
