import { afterEach, describe, expect, it, vi } from "vitest";
import { createServerConfig } from "../../config.mjs";
import { getProviderProfile, inferAssistantProviderId, resolveAssistantProviders } from "../../lib/aiProviderRegistry.mjs";
import { createProviderError, getProviderRuntime, isTechnicalProviderFailure, resolveAssistantSensitivity } from "./ai.shared.mjs";
import { requestCompatibleProvider } from "./providers/openaiCompatible.provider.mjs";

const configured = (overrides = {}) => createServerConfig({
  NODE_ENV: "test", SMART_NUTRITION_GOOGLE_API_KEY: "fixture-google",
  SMART_NUTRITION_GROQ_API_KEY: "fixture-groq", SMART_NUTRITION_NVIDIA_API_KEY: "fixture-nvidia",
  SMART_NUTRITION_CLOUDFLARE_API_TOKEN: "fixture-cloudflare", SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
  SMART_NUTRITION_OPENROUTER_API_KEY: "fixture-openrouter", ...overrides,
});
const ids = (providers) => providers.map((provider) => provider.id);
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("capability-aware provider registry", () => {
  it("uses the requested text and vision routes from the same configured registry", () => {
    const providers = configured().assistantProviders;
    expect(ids(resolveAssistantProviders(providers))).toEqual(["google", "groq", "cloudflare", "openrouter"]);
    expect(ids(resolveAssistantProviders(providers, { capabilities: ["vision", "structured"] }))).toEqual(["google", "nvidia", "cloudflare", "openrouter"]);
    expect(ids(resolveAssistantProviders(providers, { capabilities: ["text", "structured", "tools"] }))).toEqual(["google", "groq", "cloudflare", "openrouter"]);
    expect(getProviderProfile(providers.find((provider) => provider.id === "nvidia"))).toMatchObject({ jsonMode: false, capabilities: { structured: "prompt", vision: true, tools: true } });
    expect(getProviderProfile(providers.find((provider) => provider.id === "openrouter"))).toMatchObject({ dynamic: true, capabilities: { vision: "dynamic" } });
  });

  it("keeps free routing last even with the old explicit three-provider order", () => {
    const config = configured({ SMART_NUTRITION_ASSISTANT_PROVIDER_ORDER: "google,groq,openrouter" });
    expect(ids(resolveAssistantProviders(config.assistantProviders))).toEqual(["google", "groq", "cloudflare", "openrouter"]);
    expect(ids(resolveAssistantProviders(config.assistantProviders, { capabilities: ["vision"] }))).toEqual(["google", "nvidia", "cloudflare", "openrouter"]);
  });

  it("does not infer vision/JSON/tools for an unknown model or a text-only provider", () => {
    const providers = configured().assistantProviders.map((provider) => ({ ...provider, model: provider.id === "groq" ? provider.model : "unknown-model" }));
    const trace = vi.fn();
    expect(resolveAssistantProviders(providers, { capabilities: ["vision", "structured"] }, trace)).toEqual([]);
    expect(ids(resolveAssistantProviders(providers, { capabilities: ["tools"] }))).toEqual(["groq"]);
    expect(trace).toHaveBeenCalledWith("skipped", expect.objectContaining({ id: "groq" }), "capability_unsupported");
  });

  it.each([{ capabilities: [] }, { capabilities: ["video"] }, { dataSensitivity: "public" }])("rejects unsupported routing input %j", (request) => {
    expect(() => resolveAssistantProviders([], request)).toThrow("INVALID_ASSISTANT_ROUTING_REQUEST");
  });

  it("matches exact known hosts, not domains containing a provider name", () => {
    expect(inferAssistantProviderId("https://integrate.api.nvidia.com/v1")).toBe("nvidia");
    expect(inferAssistantProviderId("https://api.cloudflare.com/client/v4/accounts/x/ai/v1")).toBe("cloudflare");
    expect(inferAssistantProviderId("https://api.groq.com.attacker.test/v1")).toBe("custom");
  });
});

describe("sensitivity policy and shared health", () => {
  it("fails closed for dynamic routing even when explicitly allowlisted", () => {
    const config = configured(), providers = config.assistantProviders;
    expect(ids(resolveAssistantProviders(providers, { capabilities: ["vision"], dataSensitivity: "sensitive" }))).toEqual(["google"]);
    expect(ids(resolveAssistantProviders(providers, { capabilities: ["vision"], dataSensitivity: "sensitive", sensitiveProviders: ids(providers) }))).toEqual(["google", "nvidia", "cloudflare"]);
    expect(ids(resolveAssistantProviders(providers, { dataSensitivity: "sensitive", sensitiveProviders: [] }))).toEqual([]);
  });

  it.each([
    { unknownImage: true }, { context: { dataSensitivity: "sensitive" } },
    { context: { dataSensitivity: "normal" }, profile: { womenHealth: { mode: "pregnancy" } } },
    { context: { womenHealth: { lastPeriodStartDate: "2026-01-01" } } },
    { context: { profile: { familyLifecycleMode: "pregnancy" } } },
    { profile: { bloodPressureHistory: [{}] } }, { profile: { personalDetails: { bloodGroup: "a_pos" } } },
    { profile: { allergies: ["milk"] } }, { question: "I have diabetes" },
    { question: "Explain my lab results" }, { history: [{ text: "My medication changed" }] },
    { context: { memory: { goals: ["Manage blood pressure"] } } },
    { profile: { assistant: { onboarding: { primaryGoalNote: "Pregnancy nutrition" } } } },
  ])("recognizes sensitive canonical context %j", (request) => {
    expect(resolveAssistantSensitivity(request)).toBe("sensitive");
  });

  it("keeps ordinary food text normal and tolerates absent/malformed optional context", () => {
    expect(resolveAssistantSensitivity({ question: "Dinner ideas", context: null, profile: null, history: null })).toBe("normal");
    expect(resolveAssistantSensitivity({ context: { memory: { struggles: 1, habits: null } }, history: [null] })).toBe("normal");
  });

  it("shares technical cooldown across routes and never promotes dynamic free routing over a pinned provider", () => {
    vi.useFakeTimers();
    const config = configured(), runtime = getProviderRuntime(config);
    const google = config.assistantProviders[0], request = { capabilities: ["text"], dataSensitivity: "normal" };
    runtime.failure(google, createProviderError(google, 429, {}), request);
    expect(getProviderRuntime(config)).toBe(runtime);
    expect(ids(runtime.resolve({ capabilities: ["vision", "structured"] }))).toEqual(["nvidia", "cloudflare", "google", "openrouter"]);
    for (const provider of config.assistantProviders.filter((provider) => provider.id !== "openrouter")) runtime.failure(provider, createProviderError(provider, 503, {}), request);
    expect(ids(runtime.resolve(request))).toEqual(["google", "groq", "cloudflare", "openrouter"]);
    vi.advanceTimersByTime(config.assistantRetryCooldownMs + 1);
    expect(ids(runtime.resolve(request))[0]).toBe("google");
    runtime.failure(google, createProviderError(google, 400, {}), request);
    expect(runtime.cooling(google)).toBe(false);
    expect(getProviderRuntime(configured())).not.toBe(runtime);
  });

  it("emits only safe routing metadata even if an upstream error contains user data", () => {
    const events = [], config = { ...configured(), onAssistantRoutingEvent: (event) => events.push(event) };
    const runtime = getProviderRuntime(config), request = { capabilities: ["text"], dataSensitivity: "normal", prompt: "private-medical-content" };
    const google = runtime.resolve(request)[0];
    runtime.attempt(google, request);
    runtime.failure(google, createProviderError(google, 503, { error: { message: "private-medical-content data:image/jpeg;base64,private-image" } }), request);
    const serialized = JSON.stringify(events);
    expect(serialized).toContain('"reason":"http_503"');
    expect(serialized).not.toMatch(/fixture-|private-|base64|https/);
    expect(runtime.stateFor("google").lastError).not.toContain("private-");
    expect(events.every((entry) => Object.keys(entry).sort().join(",") === "dataSensitivity,event,model,provider,reason,requestedCapability")).toBe(true);
  });
});

describe("compatible transport provider specifics", () => {
  it.each(["cloudflare", "groq", "google", "openrouter"])("preserves all instructions and history while applying %s system-message requirements", async (id) => {
    const provider = configured().assistantProviders.find((entry) => entry.id === id);
    const messages = [{ role: "system", content: "Canonical safety rules" }, { role: "system", content: "Canonical saved context" },
      { role: "user", content: "Previous question" }, { role: "assistant", content: "Previous answer" }, { role: "user", content: "New question" }];
    const original = structuredClone(messages);
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: "Reply" } }] }) }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await requestCompatibleProvider({ provider, messages })).toBe("Reply");
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body).messages;
    expect(sent).toEqual(id === "cloudflare"
      ? [{ role: "system", content: "Canonical safety rules\n\nCanonical saved context" }, ...messages.slice(2)] : messages);
    expect(messages).toEqual(original);
  });

  it("rejects malformed Cloudflare system instructions before transport without fallback", async () => {
    const provider = configured().assistantProviders.find((entry) => entry.id === "cloudflare");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(requestCompatibleProvider({ provider, messages: [{ role: "system", content: [] }, { role: "system", content: "Context" }] }))
      .rejects.toMatchObject({ details: { status: 400 } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[3007, 408, true], [3008, 408, true], [3036, 429, true], [3040, 429, true],
    [5007, 400, false], [5004, 400, false], [3003, 400, false], [5018, 403, false], [5016, 403, false],
    [3023, 403, false], [3041, 403, false], [5035, 403, false], [3042, 404, false]])("maps Cloudflare code %s to status %s", (code, status, technical) => {
    const error = createProviderError(configured().assistantProviders.find((provider) => provider.id === "cloudflare"), 200, { errors: [{ code }] });
    expect(error.details.status).toBe(status);
    expect(isTechnicalProviderFailure(error)).toBe(technical);
  });

  it("negotiates JSON with Cloudflare and recognizes embedded error envelopes", async () => {
    const provider = configured().assistantProviders.find((entry) => entry.id === "cloudflare");
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ success: false, errors: [{ code: 3036 }] }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    const request = { provider, messages: [{ role: "user", content: "Return JSON" }], responseFormat: { type: "json_object" } };
    await expect(requestCompatibleProvider(request)).rejects.toMatchObject({ details: { status: 429 } });
    expect(await requestCompatibleProvider(request)).toBe('{"ok":true}');
    expect(fetchMock.mock.calls[1][0]).toBe(`https://api.cloudflare.com/client/v4/accounts/${"a".repeat(32)}/ai/v1/chat/completions`);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({ response_format: { type: "json_object" }, reasoning_effort: "low" });
  });
});
