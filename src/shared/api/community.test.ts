import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { communityApi, CommunityRequestError } from "./community";
import { removeClientStorageItem } from "../lib/clientPersistence";

beforeEach(() => {
  vi.stubEnv("VITE_SMART_NUTRITION_API_BASE_URL", "https://api.example.test/api");
  vi.stubGlobal("window", { location: { hostname: "app.example.test", origin: "https://app.example.test" } });
});
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks();
  removeClientStorageItem("smart-nutrition.remote-base-url");
});

describe("shared community HTTP client", () => {
  it("binds private archive reads to their expected owner with no legacy fallback", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ userId: "account-a", archive: { data: { comments: [] }, readOnly: true } })));
    vi.stubGlobal("fetch", fetch);
    expect(await communityApi.archive("account-a")).toEqual({ comments: [] });
    expect(String(fetch.mock.calls[0]![0])).toContain("/community/archive?expectedUserId=account-a");
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ userId: "account-b", archive: { data: { messages: [] } } })));
    await expect(communityApi.archive("account-a")).rejects.toMatchObject({ code: "COMMUNITY_UNAVAILABLE" });
    fetch.mockResolvedValueOnce(new Response("{}", { status: 404 }));
    await expect(communityApi.archive("account-a")).rejects.toMatchObject({ status: 404 });
    expect(fetch.mock.calls.every(([url]) => !String(url).includes("community-state"))).toBe(true);
  });
  it("uses the canonical API base, cookie session, abort signal and no-store", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], nextCursor: null })));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    await communityApi.people("Ada & Bob", undefined, controller.signal);
    const [url, options] = fetch.mock.calls[0]!;
    expect(String(url)).toBe("https://api.example.test/api/community/people?q=Ada+%26+Bob&limit=20");
    expect(options).toMatchObject({ credentials: "include", cache: "no-store" });
    controller.abort();
    expect(options.signal.aborted).toBe(false);
  });
  it("keeps the same idempotency key when retrying an explicit send", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: { id: "stored" } })));
    vi.stubGlobal("fetch", fetch);
    const input = { clientMessageId: "client-00001", text: "Hello" };
    await communityApi.send("pair-1", input);
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ message: { id: "stored" } })));
    await communityApi.send("pair-1", input);
    expect(fetch.mock.calls.map(([, options]) => JSON.parse(options.body))).toEqual([input, input]);
  });
  it("treats only a missing older backend capability as disabled", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 404 })));
    expect(await communityApi.capabilities()).toEqual({ enabled: false, version: 1 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    await expect(communityApi.capabilities()).rejects.toMatchObject({ status: 503 });
  });
  it("rejects failed writes and does not expose raw server message text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "COMMUNITY_FORBIDDEN", message: "private server details" }), { status: 403 })));
    await expect(communityApi.requestFriend("peer")).rejects.toEqual(new CommunityRequestError("COMMUNITY_FORBIDDEN", 403));
  });
  it("cancels abandoned reads and bounds pending requests so a retry stays possible", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_url: unknown, options: RequestInit) => new Promise((_, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const request = communityApi.profile(controller.signal);
    const rejected = expect(request).rejects.toMatchObject({ name: "AbortError" });
    controller.abort();
    await rejected;
    const timedRequest = communityApi.profile();
    const timedRejected = expect(timedRequest).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    await vi.advanceTimersByTimeAsync(20_000);
    await timedRejected;
  });
  it("renews an expired access cookie once through the canonical refresh client", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: "fixture-user" } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ profile: null })));
    vi.stubGlobal("fetch", fetch);
    expect(await communityApi.profile()).toEqual({ profile: null });
    expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.example.test/api/community/profile",
      "https://api.example.test/api/auth/refresh",
      "https://api.example.test/api/community/profile",
    ]);
    expect(fetch.mock.calls.every(([, options]) => options.credentials === "include")).toBe(true);
  });
});
