import { afterEach, describe, expect, it, vi } from "vitest";
import { buildVisionPrompt, normalizeVisionAnalysis, tryAnalyzeVisionJson } from "./visionAnalysis.mjs";
import { createServerConfig } from "../../config.mjs";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const visionRequest = () => ({ config: createServerConfig({ SMART_NUTRITION_GOOGLE_API_KEY: "fixture-google",
  SMART_NUTRITION_GROQ_API_KEY: "fixture-groq", SMART_NUTRITION_OPENROUTER_API_KEY: "fixture-openrouter" }),
  normalizedPhoto: { base64: "synthetic-image" }, dataSensitivity: "normal", prompt: "Return JSON", normalizePayload: (value) => value?.visible ? value : null });

const templateBreakfastPayload = {
  dishName: "Breakfast photo draft",
  confidence: 0.28,
  imageQuality: "clear",
  interpretations: [
    {
      id: "candidate-1",
      title: "Breakfast photo draft",
      confidence: 0.28,
      reason: "Generic breakfast guess",
      items: [
        {
          name: "Greek yogurt",
          portionRangeGrams: { min: 120, max: 180 },
          confidence: 0.28,
          reason: "Template item",
          estimatedNutritionPer100g: {
            calories: 80,
            protein: 10,
            fat: 2,
            carbs: 4,
          },
        },
        {
          name: "Oats",
          portionRangeGrams: { min: 40, max: 70 },
          confidence: 0.26,
          reason: "Template item",
          estimatedNutritionPer100g: {
            calories: 380,
            protein: 13,
            fat: 7,
            carbs: 60,
          },
        },
        {
          name: "Banana",
          portionRangeGrams: { min: 80, max: 120 },
          confidence: 0.24,
          reason: "Template item",
          estimatedNutritionPer100g: {
            calories: 89,
            protein: 1,
            fat: 0,
            carbs: 23,
          },
        },
      ],
    },
  ],
};

describe("visionAnalysis", () => {
  const fullVisionRequest = () => ({ ...visionRequest(), config: createServerConfig({ NODE_ENV: "test",
    SMART_NUTRITION_GOOGLE_API_KEY: "fixture-google", SMART_NUTRITION_GROQ_API_KEY: "fixture-groq",
    SMART_NUTRITION_NVIDIA_API_KEY: "fixture-nvidia", SMART_NUTRITION_CLOUDFLARE_API_TOKEN: "fixture-token",
    SMART_NUTRITION_CLOUDFLARE_ACCOUNT_ID: "a".repeat(32), SMART_NUTRITION_OPENROUTER_API_KEY: "fixture-router" }) });

  it.each([0, 1, 2, 3])("uses the full vision route after %s technical failures, never Groq", async (failures) => {
    const fetchMock = vi.fn(async () => fetchMock.mock.calls.length <= failures
      ? { ok: false, status: 503, json: async () => ({ error: { message: "Unavailable" } }) }
      : { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"visible":true}' } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(fullVisionRequest())).toEqual({ visible: true });
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).hostname)).toEqual([
      "generativelanguage.googleapis.com", "integrate.api.nvidia.com", "api.cloudflare.com", "openrouter.ai",
    ].slice(0, failures + 1));
    for (const [url, options] of fetchMock.mock.calls.slice(1)) {
      const body = JSON.parse(options.body);
      expect(body.messages[1].content[1]).toMatchObject({ type: "image_url", image_url: { url: "data:image/jpeg;base64,synthetic-image" } });
      if (new URL(url).hostname === "integrate.api.nvidia.com") {
        expect(body).not.toHaveProperty("response_format");
        expect(body).toMatchObject({ chat_template_kwargs: { enable_thinking: false } });
      } else expect(body.response_format).toEqual({ type: "json_object" });
      if (new URL(url).hostname === "openrouter.ai") expect(body.provider).toEqual({ require_parameters: true });
    }
  });

  it.each(["network", "timeout", 429, 503])("falls back from NVIDIA vision on technical %s", async (failure) => {
    const request = fullVisionRequest();
    request.config.assistantProviders = request.config.assistantProviders.filter((provider) => provider.id !== "google");
    const fetchMock = vi.fn(async () => {
      if (fetchMock.mock.calls.length === 1) {
        if (failure === "network") throw new TypeError("fetch failed");
        if (failure === "timeout") throw new DOMException("aborted", "AbortError");
        return { ok: false, status: failure, json: async () => ({}) };
      }
      return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: '{"visible":true}' } }] }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(request)).toEqual({ visible: true });
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(["integrate.api.nvidia.com", "api.cloudflare.com"]);
  });

  it.each([400, 401, 403, 404, "empty", "invalid-json", "invalid-schema"])("does not mask NVIDIA configuration/response error %s with another provider", async (failure) => {
    const request = fullVisionRequest();
    request.config.assistantProviders = request.config.assistantProviders.filter((provider) => provider.id !== "google");
    const fetchMock = vi.fn(async () => ({ ok: typeof failure === "string", status: typeof failure === "string" ? 200 : failure,
      json: async () => ({ choices: [{ message: { content: failure === "empty" ? "" : failure === "invalid-json" ? "not-json" : '{"visible":false}' } }] }) }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(request)).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("skips unregistered vision models before making any HTTP request", async () => {
    const request = fullVisionRequest();
    request.config.assistantProviders = request.config.assistantProviders.map((provider) => ({ ...provider, model: "unsupported-model" }));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(request)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("treats an unclassified image as sensitive and excludes free routing", async () => {
    const request = fullVisionRequest();
    delete request.dataSensitivity;
    const fetchMock = vi.fn(async () => ({ ok: false, status: 503, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(request)).toBeNull();
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(["generativelanguage.googleapis.com"]);
  });

  it("keeps vision in Google/OpenRouter and skips the text-only Groq model", async () => {
    const fetchMock = vi.fn(async () => fetchMock.mock.calls.length === 1
      ? { ok: false, status: 429, json: async () => ({ error: { message: "Synthetic rate limit" } }) }
      : { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ visible: true }) } }] }) });
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(visionRequest())).toEqual({ visible: true });
    expect(fetchMock.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(["generativelanguage.googleapis.com", "openrouter.ai"]);
    const google = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(google.generationConfig).not.toHaveProperty("temperature");
    expect(google.generationConfig).toMatchObject({ responseMimeType: "application/json", thinkingConfig: { thinkingLevel: "LOW" } });
    const router = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(router).toMatchObject({ model: "openrouter/free", response_format: { type: "json_object" } });
    expect(router.messages[1].content[1].type).toBe("image_url");
  });

  it.each([400, 401, 403, "invalid-json", "invalid-schema", "low-confidence"])("does not switch vision providers for %s", async (failure) => {
    const fetchMock = vi.fn(async () => ({ ok: typeof failure === "string", status: failure,
      json: async () => typeof failure === "string" ? { candidates: [{ content: { parts: [{ text: failure === "invalid-json" ? "not-json" : JSON.stringify({ visible: false }) }] } }] } : { error: { message: "Synthetic rejected request" } } }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await tryAnalyzeVisionJson(visionRequest())).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("asks the provider to recognize visible food in the user's language", () => {
    const prompt = buildVisionPrompt({
      mealType: "lunch",
      dietStyle: "balanced",
      blockedTokens: ["dairy"],
      language: "uk",
    });

    expect(prompt).toContain("recognition first");
    expect(prompt).toContain("language: uk");
    expect(prompt).toContain("Use uk for user-facing");
    expect(prompt).toContain("Never return a generic template breakfast");
    expect(prompt).toContain("Greek yogurt, oats, banana");
  });

  it("rejects generic breakfast template hallucinations instead of saving fake foods", () => {
    expect(normalizeVisionAnalysis(templateBreakfastPayload)).toBeNull();
  });

  it("rejects the same generic breakfast template even when the provider claims high confidence", () => {
    expect(
      normalizeVisionAnalysis({
        ...templateBreakfastPayload,
        confidence: 0.99,
        interpretations: templateBreakfastPayload.interpretations.map((interpretation) => ({
          ...interpretation,
          confidence: 0.99,
          items: interpretation.items.map((item) => ({ ...item, confidence: 0.99 })),
        })),
      })
    ).toBeNull();
  });

  it("keeps specific visible meal candidates for user review", () => {
    const result = normalizeVisionAnalysis({
      dishName: "Chicken rice bowl",
      confidence: 0.62,
      imageQuality: "clear",
      interpretations: [
        {
          id: "candidate-1",
          title: "Chicken rice bowl",
          confidence: 0.62,
          reason: "Visible rice and chicken pieces",
          items: [
            {
              name: "Rice cooked",
              portionRangeGrams: { min: 120, max: 200 },
              confidence: 0.65,
              reason: "Visible grain base",
              estimatedNutritionPer100g: {
                calories: 130,
                protein: 2.7,
                fat: 0.3,
                carbs: 28,
              },
            },
            {
              name: "Chicken breast",
              portionRangeGrams: { min: 100, max: 160 },
              confidence: 0.58,
              reason: "Visible sliced protein",
              estimatedNutritionPer100g: {
                calories: 165,
                protein: 31,
                fat: 3.6,
                carbs: 0,
              },
            },
          ],
        },
      ],
    });

    expect(result).toMatchObject({
      dishName: "Chicken rice bowl",
      recognitionStatus: "needs_review",
      manualReviewRequired: true,
      items: [
        { name: "Rice cooked" },
        { name: "Chicken breast" },
      ],
    });
  });
});
