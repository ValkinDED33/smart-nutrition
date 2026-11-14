import { AssistantApiError } from "../../../lib/domain.mjs";
import { getProviderProfile } from "../../../lib/aiProviderRegistry.mjs";
import {
  DEFAULT_PROVIDER_MAX_TOKENS,
  buildOpenAiCompatibleMessages,
  buildProviderGenerationConfig,
  createProviderError,
  extractAssistantText,
  normalizeText,
  readProviderPayload,
} from "../ai.shared.mjs";
import {
  callGoogleNativeProvider,
  shouldRetryWithGoogleNative,
} from "./googleNative.provider.mjs";

const buildOpenAiCompatibleHeaders = (provider) => {
  const headers = {
    Accept: "application/json",
    "Content-Type": "application/json",
    Authorization: `Bearer ${provider.apiKey}`,
  };

  if (provider.id === "openrouter") {
    if (provider.httpReferer) {
      headers["HTTP-Referer"] = provider.httpReferer;
    }

    if (provider.title) {
      headers["X-Title"] = provider.title;
    }
  }

  return headers;
};

const buildProviderMessages = (messages, profile) => {
  if (!profile.singleSystemMessage) return messages;
  const firstConversationIndex = messages.findIndex((message) => message.role !== "system");
  const count = firstConversationIndex < 0 ? messages.length : firstConversationIndex;
  if (count < 2) return messages;
  const instructions = messages.slice(0, count);
  if (instructions.some((message) => typeof message.content !== "string")) {
    throw new AssistantApiError("ASSISTANT_RUNTIME_FAILED", "Provider system instructions must be text.", { status: 400 });
  }
  return [{ role: "system", content: instructions.map((message) => message.content).join("\n\n") }, ...messages.slice(count)];
};

export const requestCompatibleProvider = async ({ provider, messages, signal, maxTokens = DEFAULT_PROVIDER_MAX_TOKENS, temperature = provider.temperature, responseFormat }) => {
  const profile = getProviderProfile(provider);
  const response = await fetch(`${provider.baseUrl}${provider.apiPath}`, {
    method: "POST", headers: buildOpenAiCompatibleHeaders(provider),
    body: JSON.stringify({ model: provider.model, ...buildProviderGenerationConfig(provider, { temperature }),
      max_tokens: maxTokens, messages: buildProviderMessages(messages, profile),
      ...(responseFormat && profile.jsonMode ? { response_format: responseFormat } : {}),
      ...(profile.dynamic ? { provider: { require_parameters: true } } : {}),
    }), signal,
  });
  const payload = await readProviderPayload(response);
  if (!response.ok || payload?.error || payload?.success === false || payload?.errors?.length) {
    throw createProviderError(provider, response.ok ? Number(payload?.error?.code) || response.status : response.status, payload);
  }
  const text = extractAssistantText(payload);
  if (!text) throw new AssistantApiError("ASSISTANT_RUNTIME_FAILED", "The remote assistant provider returned an empty response.",
    { providerId: provider.id, providerLabel: provider.label, providerModel: provider.model });
  return text;
};

const callOpenAiCompatibleProvider = async ({ question, quickQuestionId, context, history, provider, signal }) =>
  normalizeText(await requestCompatibleProvider({ provider, signal, maxTokens: provider.maxTokens ?? DEFAULT_PROVIDER_MAX_TOKENS,
    messages: buildOpenAiCompatibleMessages({ context, history, question, quickQuestionId }) }), { maxLength: 4_000 });

export const callAiProvider = async ({
  question,
  quickQuestionId,
  context,
  history,
  provider,
  signal,
}) => {
  try {
    return await callOpenAiCompatibleProvider({
      question,
      quickQuestionId,
      context,
      history,
      provider,
      signal,
    });
  } catch (error) {
    if (shouldRetryWithGoogleNative(provider, error)) {
      return callGoogleNativeProvider({
        question,
        quickQuestionId,
        context,
        history,
        provider,
        signal,
      });
    }

    throw error;
  }
};
