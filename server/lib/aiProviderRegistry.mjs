export const assistantProviderLabels = {
  google: "Google AI Studio", groq: "Groq", nvidia: "NVIDIA NIM", cloudflare: "Cloudflare Workers AI",
  openrouter: "OpenRouter", openai: "OpenAI", custom: "Custom OpenAI-compatible",
};
export const assistantProviderDefaultModels = {
  google: "gemini-3.8-flash", groq: "openai/gpt-oss-120b",
  nvidia: "nvidia/nemotron-3.5-super-vl-120b-a12b", cloudflare: "@cf/qwen/qwen3.8-27b",
  openrouter: "openrouter/free", openai: "gpt-4.1-mini",
};
export const assistantProviderPriority = ["google", "groq", "nvidia", "cloudflare", "openrouter", "openai", "custom"];
const all = { text: true, vision: true, structured: true, tools: true };
const profiles = [
  { id: "google", matches: (model) => /^gemini-(?:2|3)(?:\.\d+)?-(?:flash|pro)(?:-|$)/.test(model), capabilities: all, jsonMode: true },
  { id: "groq", matches: (model) => /^openai\/gpt-oss-(?:20b|120b)$/.test(model), capabilities: { ...all, vision: false }, jsonMode: true },
  { id: "nvidia", matches: (model) => model === assistantProviderDefaultModels.nvidia, capabilities: { ...all, structured: "prompt" }, jsonMode: false, routes: ["vision"] },
  { id: "cloudflare", matches: (model) => model === assistantProviderDefaultModels.cloudflare, capabilities: all, jsonMode: true, singleSystemMessage: true },
  { id: "openrouter", matches: (model) => model === assistantProviderDefaultModels.openrouter,
    capabilities: { text: "dynamic", vision: "dynamic", structured: "dynamic", tools: "dynamic" }, jsonMode: true, dynamic: true },
  { id: "openai", matches: (model) => /^(?:gpt-4\.1(?:-mini|-nano)?|gpt-4o(?:-mini)?)$/.test(model), capabilities: all, jsonMode: true },
];
export const getProviderProfile = (provider) => {
  const profile = profiles.find((entry) => entry.id === provider.id && entry.matches(String(provider.model ?? "")));
  if (profile) return profile;
  // Legacy compatible endpoints keep text support; unknown image/JSON support is not inferred.
  if (["google", "groq", "openrouter", "openai", "custom"].includes(provider.id)) {
    return { capabilities: { text: true, vision: false, structured: false, tools: false }, jsonMode: false, known: false };
  }
  return { capabilities: {}, jsonMode: false, known: false };
};

export const inferAssistantProviderId = (baseUrl) => {
  let host;
  try { host = new URL(baseUrl).hostname; } catch { return "custom"; }
  return new Map([["generativelanguage.googleapis.com", "google"], ["api.groq.com", "groq"],
    ["integrate.api.nvidia.com", "nvidia"], ["api.cloudflare.com", "cloudflare"],
    ["openrouter.ai", "openrouter"], ["api.openai.com", "openai"]]).get(host) ?? "custom";
};

export const configuredAssistantProviders = (config) => {
  if (Array.isArray(config.assistantProviders) && config.assistantProviders.length) return config.assistantProviders;
  if (!config.assistantRuntimeConfigured || !config.assistantApiKey || !config.assistantModel) return [];
  const id = inferAssistantProviderId(config.assistantBaseUrl);
  return [{ id, label: assistantProviderLabels[id] ?? assistantProviderLabels.custom, apiKey: config.assistantApiKey,
    model: config.assistantModel, baseUrl: config.assistantBaseUrl, apiPath: config.assistantApiPath,
    timeoutMs: config.assistantTimeoutMs, temperature: config.assistantTemperature,
    title: id === "openrouter" ? "Smart Nutrition" : null, httpReferer: null }];
};

export const resolveAssistantProviders = (providers, { capabilities = ["text"], dataSensitivity = "normal", sensitiveProviders = ["google", "groq"] } = {}, trace = () => {}) => {
  if (!capabilities.length || capabilities.some((value) => !["text", "vision", "structured", "tools"].includes(value)) ||
      !["normal", "sensitive"].includes(dataSensitivity)) throw new Error("INVALID_ASSISTANT_ROUTING_REQUEST");
  const route = capabilities.includes("vision") ? "vision" : "text";
  const selected = [];
  for (const provider of providers) {
    const profile = getProviderProfile(provider);
    const reason = profile.routes && !profile.routes.includes(route) ? "route_not_enabled"
      : capabilities.some((capability) => !Object.entries(profile.capabilities).find(([name]) => name === capability)?.[1]) ? "capability_unsupported"
        : dataSensitivity === "sensitive" && (profile.dynamic || !sensitiveProviders.includes(provider.id)) ? "sensitive_policy" : null;
    if (reason) trace("skipped", provider, reason);
    else selected.push(provider);
  }
  for (const id of route === "vision" ? ["google", "nvidia", "cloudflare", "openrouter"] : ["google", "groq", "cloudflare", "openrouter"]) {
    if (!providers.some((provider) => provider.id === id)) trace("skipped", { id }, "credentials_missing");
  }
  // An old explicit three-provider order must not place the dynamic router before newly configured fallbacks.
  return [...selected.filter((provider) => !getProviderProfile(provider).dynamic), ...selected.filter((provider) => getProviderProfile(provider).dynamic)];
};
