import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCommunityReport, listContentReportsPage, reviewCommunityReport } from "./platform";
import { removeClientStorageItem } from "../lib/clientPersistence";
const MODERATOR_ID = "moderator-1";

beforeEach(() => {
  vi.stubEnv("VITE_SMART_NUTRITION_API_BASE_URL", "https://api.example.test/api");
  vi.stubGlobal("window", { location: { hostname: "app.example.test", origin: "https://app.example.test" } });
});
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks();
  removeClientStorageItem("smart-nutrition.remote-base-url");
});

describe("admin report HTTP client", () => {
  it("uses a bounded canonical cookie request with account guard, status and cursor", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [], nextCommunityCursor: null, canReviewCommunity: true })));
    vi.stubGlobal("fetch", fetch);
    await listContentReportsPage(MODERATOR_ID, "cursor-1", undefined, "dismissed");
    const [url, options] = fetch.mock.calls[0]!;
    const parsed = new URL(String(url));
    expect(parsed.pathname).toBe("/api/admin/reports");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({ afterCommunity: "cursor-1", expectedUserId: MODERATOR_ID, status: "dismissed" });
    expect(options).toMatchObject({ credentials: "include", cache: "no-store" });
  });

  it("refreshes expired auth once before fetching evidence", async () => {
    const report = { id: "report-1", source: "community", canDecide: true };
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: MODERATOR_ID } })))
      .mockResolvedValueOnce(new Response(JSON.stringify(report)));
    vi.stubGlobal("fetch", fetch);
    expect(await getCommunityReport("report-1", MODERATOR_ID)).toEqual(report);
    expect(fetch.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
      "/api/admin/reports/community/report-1", "/api/auth/refresh", "/api/admin/reports/community/report-1",
    ]);
  });

  it("requires a confirmed decision receipt and never treats a failed or mismatched write as saved", async () => {
    const input = { expectedUserId: MODERATOR_ID, decision: "reviewed" as const, expectedStatus: "open" as const, note: "Reviewed safely" };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "report-1", status: "open" })));
    vi.stubGlobal("fetch", fetch);
    await expect(reviewCommunityReport("report-1", input)).rejects.toMatchObject({ code: "REMOTE_API_UNAVAILABLE" });
    expect(JSON.parse(fetch.mock.calls[0]![1].body)).toEqual(input);
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ code: "REPORT_CONFLICT", message: "Private database details" }), { status: 409 }));
    await expect(reviewCommunityReport("report-1", input)).rejects.toMatchObject({ code: "REPORT_CONFLICT", status: 409 });
    fetch.mockResolvedValueOnce(new Response(JSON.stringify({ id: "report-1", status: "reviewed", reviewNote: input.note })));
    expect((await reviewCommunityReport("report-1", input)).status).toBe("reviewed");
  });

  it("aborts abandoned private reads without caching their response", async () => {
    const fetch = vi.fn((_url: unknown, options: RequestInit) => new Promise((_, reject) => {
      options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const pending = getCommunityReport("report-1", MODERATOR_ID, controller.signal);
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    controller.abort(); await rejected;
  });
});
