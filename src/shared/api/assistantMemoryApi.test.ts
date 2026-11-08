import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAssistantMemory, forgetAssistantMemory, saveAssistantMemory } from "./assistant";
import { removeClientStorageItem } from "../lib/clientPersistence";
const memory = { userId: "fixture-user", revision: 1, enabled: true, goals: ["Current"], struggles: [], habits: [], motivationTriggers: [], favoriteFoods: [], recentProblems: [], updatedAt: "2026-11-05" };
beforeEach(() => {
  vi.stubEnv("VITE_SMART_NUTRITION_API_BASE_URL", "https://api.example.test/api");
  vi.stubGlobal("window", { location: { hostname: "app.example.test", origin: "https://app.example.test" } });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); removeClientStorageItem("smart-nutrition.remote-base-url"); });

describe("canonical assistant memory client", () => {
  it("does not cache a response under a different account after an in-flight session change", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ memory: { ...memory, userId: "other" }, profileContext: {} }))));
    await expect(fetchAssistantMemory(undefined, "fixture-user")).rejects.toMatchObject({ code: "ASSISTANT_AUTH_REQUIRED" });
  });
  it("reads the actual server memory and profile projection with cookie auth", async () => {
    const payload = { memory, profileContext: { goals: ["Saved profile"], struggles: [], supportStyles: ["direct"], assistantName: "Saved", preferredName: "User" } };
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(payload)));
    vi.stubGlobal("fetch", fetch);
    expect(await fetchAssistantMemory()).toEqual(payload);
    expect(fetch.mock.calls[0]?.[0]).toBe("https://api.example.test/api/assistant/memory");
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({ credentials: "include", cache: "no-store" });
  });
  it("rejects missing canonical memory rather than showing an invented empty result", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ profileContext: {} }))));
    await expect(fetchAssistantMemory()).rejects.toMatchObject({ code: "ASSISTANT_RESPONSE_INVALID" });
  });
  it("saves with a revision and rejects a stale success payload", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ memory: { ...memory, revision: 2, goals: ["Corrected"] } })));
    vi.stubGlobal("fetch", fetch);
    expect((await saveAssistantMemory({ revision: 1, goals: ["Corrected"] })).goals).toEqual(["Corrected"]);
    expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body))).toEqual({ revision: 1, goals: ["Corrected"] });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ memory }))));
    await expect(saveAssistantMemory({ revision: 1, goals: ["Corrected"] })).rejects.toMatchObject({ code: "ASSISTANT_RESPONSE_INVALID" });
  });
  it("does not confirm forgetting when facts remain or automatic memory stays enabled", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ memory: { ...memory, revision: 2 } }))));
    await expect(forgetAssistantMemory(1)).rejects.toMatchObject({ code: "ASSISTANT_RESPONSE_INVALID" });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ memory: { ...memory, revision: 2, enabled: false, goals: [] } }))));
    expect((await forgetAssistantMemory(1)).enabled).toBe(false);
  });
  it("keeps conflict recovery without displaying raw private exception text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: "ASSISTANT_MEMORY_CONFLICT", message: "private database details" }), { status: 409 })));
    await expect(saveAssistantMemory({ revision: 1, enabled: false })).rejects.toMatchObject({ code: "ASSISTANT_REQUEST_FAILED", status: 409 });
  });
});
