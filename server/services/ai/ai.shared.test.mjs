import { describe, expect, it } from "vitest";
import { AssistantApiError } from "../../lib/domain.mjs";
import { buildProviderGenerationConfig, isTechnicalProviderFailure, readProviderPayload } from "./ai.shared.mjs";

describe("shared provider compatibility and failure policy", () => {
  it.each([408, 429, 500, 502, 503, 504, 599])("allows technical HTTP %s fallback", (status) => {
    expect(isTechnicalProviderFailure(new AssistantApiError("ASSISTANT_RUNTIME_FAILED", "provider failure", { status }))).toBe(true);
  });
  it.each([200, 400, 401, 402, 403, 404, 422])("does not mask HTTP %s by switching providers", (status) => {
    expect(isTechnicalProviderFailure(new AssistantApiError("ASSISTANT_RUNTIME_FAILED", "provider failure", { status }))).toBe(false);
  });
  it("recognizes network and timeout failures, not parser/programming/model-quality errors", () => {
    for (const error of [new DOMException("aborted", "AbortError"), new DOMException("timeout", "TimeoutError"),
      new TypeError("fetch failed"), new Error("connection lost", { cause: { code: "ECONNRESET" } })]) expect(isTechnicalProviderFailure(error)).toBe(true);
    for (const error of [new SyntaxError("Invalid JSON"), new TypeError("Unexpected data shape"), new Error("Model answer is unhelpful")]) expect(isTechnicalProviderFailure(error)).toBe(false);
  });
  it("omits unsupported Gemini 3.8 sampling in compatible and native requests", () => {
    const provider = { id: "google", model: "gemini-3.8-flash", temperature: 0.4 };
    expect(buildProviderGenerationConfig(provider)).toEqual({ reasoning_effort: "low" });
    expect(buildProviderGenerationConfig(provider, { temperature: 0.1, googleNative: true })).toEqual({ thinkingConfig: { thinkingLevel: "LOW" } });
    expect(buildProviderGenerationConfig({ id: "custom", model: "fixture", temperature: 0.6 })).toEqual({ temperature: 0.6 });
    expect(buildProviderGenerationConfig({ id: "groq", model: "openai/gpt-oss-120b", temperature: 0.4 })).toEqual({ temperature: 0.4, reasoning_effort: "low" });
  });
  it("does not turn a disconnected response stream into a semantic empty answer", async () => {
    await expect(readProviderPayload({ json: async () => { throw new TypeError("terminated"); } })).rejects.toThrow("terminated");
    expect(await readProviderPayload({ json: async () => { throw new SyntaxError("Invalid JSON"); } })).toBeNull();
  });
});
