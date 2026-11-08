import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRemoteAccountBackup, fetchRemoteAccountExport, listRemoteAccountBackups, remoteAuthProvider } from "./authRemote";
import { removeClientStorageItem } from "../lib/clientPersistence";
import { clearCachedRemoteState, readCachedRemoteSnapshot } from "../lib/remoteStateCache";

const OWNER = "account-a";
const OLD_EMAIL = "old-name@example.test";
beforeEach(() => {
  vi.stubEnv("VITE_SMART_NUTRITION_API_BASE_URL", "https://api.example.test/api");
  vi.stubGlobal("window", { location: { hostname: "app.example.test", origin: "https://app.example.test" } });
  clearCachedRemoteState();
});
afterEach(() => {
  vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks();
  removeClientStorageItem("smart-nutrition.remote-base-url"); clearCachedRemoteState();
});

describe("account action identity guards", () => {
  it("refuses foreign backup receipts and malformed lists instead of showing an empty successful result", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ userId: "account-b", items: [] })));
    vi.stubGlobal("fetch", fetch);
    await expect(listRemoteAccountBackups(OWNER)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ userId: OWNER })));
    await expect(listRemoteAccountBackups(OWNER)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ userId: OWNER, id: "other-backup", payload: {} })));
    await expect(fetchRemoteAccountBackup("backup-1", OWNER)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ userId: OWNER, id: "backup-1", payload: {} })));
    expect((await fetchRemoteAccountBackup("backup-1", OWNER)).id).toBe("backup-1");
  });
  it("exports without caching or applying its snapshot and verifies the returned owner", async () => {
    const exported = { user: { id: OWNER }, snapshot: { updatedAt: "2026-01-01", meal: { items: [] } } };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(exported)));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchRemoteAccountExport(OWNER)).toEqual(exported);
    expect(readCachedRemoteSnapshot()).toBeNull();
    const [url, options] = fetch.mock.calls[0]!;
    expect(new URL(String(url)).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.cache).toBe("no-store");
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ ...exported, user: { id: "account-b" } })));
    await expect(fetchRemoteAccountExport(OWNER)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
  });

  it("retains the original expected owner after cookie refresh rather than deleting the new session owner", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "account-b" } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "FORBIDDEN" }), { status: 403 }));
    vi.stubGlobal("fetch", fetch);
    await expect(remoteAuthProvider.deleteAccount(OLD_EMAIL, OWNER)).rejects.toBeInstanceOf(Error);
    const deletions = fetch.mock.calls.filter(([, options]) => options.method === "DELETE");
    expect(deletions).toHaveLength(2);
    expect(deletions.every(([url]) => new URL(String(url)).pathname === `/api/account/${OWNER}`)).toBe(true);
  });

  it("does not complete an abandoned account deletion locally", async () => {
    const fetch = vi.fn((_url: unknown, options: RequestInit) => new Promise((_, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const pending = remoteAuthProvider.deleteAccount(OLD_EMAIL, OWNER, controller.signal);
    const rejected = expect(pending).rejects.toBeInstanceOf(Error);
    controller.abort(); await rejected;
  });

  it("refuses an old backend without falling back to unscoped destructive endpoints", async () => {
    const fetch = vi.fn().mockImplementation(async () => new Response(JSON.stringify({ code: "NOT_FOUND" }), { status: 404 }));
    vi.stubGlobal("fetch", fetch);
    await expect(remoteAuthProvider.deleteAccount(OLD_EMAIL, OWNER)).rejects.toBeInstanceOf(Error);
    await expect(remoteAuthProvider.logoutEverywhere(OWNER)).rejects.toBeInstanceOf(Error);
    expect(fetch.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      `/api/account/${OWNER}`, `/api/auth/logout-all/${OWNER}`,
    ]);
  });
});
