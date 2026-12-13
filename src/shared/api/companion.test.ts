import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { companionApi } from "./companion";
import { assistantCompanionKinds } from "../../../contracts/assistantCompanionKinds.mjs";
import { clearCachedRemoteState, readCachedRemoteSnapshot } from "../lib/remoteStateCache";
import { removeClientStorageItem } from "../lib/clientPersistence";
import { createInitialCompanionState } from "../../companion";

const OWNER = "companion-A";
const NEON_ITEM = "robot-neon";
const INVALID_RESPONSE = "COMPANION_RESPONSE_INVALID";
const receipt = () => ({ userId: OWNER, companion: { ...createInitialCompanionState("2026-11-08T10:00:00.000Z"), serverUserId: OWNER, serverRevision: 1 },
  revision: 1, companionKind: null, changed: false, awardedEvents: [], meta: null });
beforeEach(() => {
  vi.stubEnv("VITE_SMART_NUTRITION_API_BASE_URL", "https://api.example.test/api");
  vi.stubGlobal("window", { location: { hostname: "app.example.test", origin: "https://app.example.test" } });
  clearCachedRemoteState();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); removeClientStorageItem("smart-nutrition.remote-base-url"); clearCachedRemoteState(); });

describe("canonical companion HTTP contract", () => {
  it.each(assistantCompanionKinds)("accepts confirmed supported appearance %s", async (kind) => {
    const response = { ...receipt(), companionKind: kind };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(response))));
    expect(await companionApi.progress(OWNER)).toEqual(response);
  });

  it.each([undefined, "", "unknown_kind", "constructor", "__proto__", {}, ["robot"]])(
    "rejects unknown response appearance %j without writing cache",
    async (kind) => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...receipt(), companionKind: kind }))));
      await expect(companionApi.progress(OWNER)).rejects.toThrow(INVALID_RESPONSE);
      expect(readCachedRemoteSnapshot()).toBeNull();
    }
  );

  it("uses cookies and an owner-scoped uncached POST without any browser reward arithmetic", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify(receipt())));
    vi.stubGlobal("fetch", fetch);
    expect(await companionApi.progress(OWNER)).toEqual(receipt());
    await companionApi.select(OWNER, NEON_ITEM);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls.map(([url]) => new URL(url).pathname)).toEqual([`/api/companion-progress/${OWNER}`, `/api/companion-progress/${OWNER}/appearance`]);
    expect(calls.map(([, options]) => JSON.parse(String(options.body)))).toEqual([{}, { itemId: NEON_ITEM }]);
    expect(calls.every(([, options]) => options.credentials === "include" && options.cache === "no-store")).toBe(true);
    expect(readCachedRemoteSnapshot()).toBeNull();
  });

  it.each([
    { userId: "foreign" }, { companion: { ...receipt().companion, serverUserId: "foreign" } },
    { companion: { ...receipt().companion, coins: -1 } }, { revision: 2 }, { awardedEvents: null },
    { companion: { ...receipt().companion, serverRevision: undefined } },
  ])("refuses malformed or foreign receipts: %j", async (patch) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ...receipt(), ...patch }))));
    await expect(companionApi.progress(OWNER)).rejects.toThrow(INVALID_RESPONSE);
    expect(readCachedRemoteSnapshot()).toBeNull();
  });

  it("keeps the original owner across cookie refresh and never buys for the replacement session", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "B" } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "FORBIDDEN" }), { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    await expect(companionApi.select(OWNER, NEON_ITEM)).rejects.toBeInstanceOf(Error);
    const purchases = fetch.mock.calls.filter(([url]) => String(url).includes("/appearance"));
    expect(purchases).toHaveLength(2);
    expect(purchases.every(([url]) => new URL(String(url)).pathname === `/api/companion-progress/${OWNER}/appearance`)).toBe(true);
  });

  it("refuses an old backend without using the retired whole-state writer", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ code: "NOT_FOUND" }), { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await expect(companionApi.progress(OWNER)).rejects.toBeInstanceOf(Error);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("does not accept a response after its view was abandoned", async () => {
    const controller = new AbortController();
    vi.stubGlobal("fetch", vi.fn(async () => { controller.abort(); return new Response(JSON.stringify(receipt())); }));
    await expect(companionApi.progress(OWNER, controller.signal)).rejects.toBeInstanceOf(Error);
    expect(readCachedRemoteSnapshot()).toBeNull();
  });
});
