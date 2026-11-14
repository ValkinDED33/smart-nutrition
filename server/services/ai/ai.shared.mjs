import { AssistantApiError } from "../../lib/domain.mjs";
import { buildAssistantSystemPrompt } from "./assistantOrchestrationPrompt.mjs";
import { configuredAssistantProviders, getProviderProfile, resolveAssistantProviders } from "../../lib/aiProviderRegistry.mjs";

export const DEFAULT_PROVIDER_MAX_TOKENS = 512;

export const readProviderPayload = (response) => response.json().catch((error) => {
  if (error?.name === "SyntaxError") return null;
  throw error;
});

export const isTechnicalProviderFailure = (error) => {
  const status = Number(error?.details?.status);
  if (Number.isInteger(status) && status > 0) return status === 408 || status === 429 || (status >= 500 && status <= 599);
  if (error?.name === "AbortError" || error?.name === "TimeoutError") return true;
  const code = error?.cause?.code ?? error?.code;
  if (["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH",
    "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET"].includes(code)) return true;
  return error instanceof TypeError && /fetch failed|failed to fetch|networkerror|network request failed|terminated/i.test(error.message);
};

export const buildProviderGenerationConfig = (provider, { temperature = provider.temperature, googleNative = false } = {}) => {
  if (provider.id === "google" && /^gemini-3\.8(?:-|$)/.test(provider.model)) {
    return googleNative ? { thinkingConfig: { thinkingLevel: "LOW" } } : { reasoning_effort: "low" };
  }
  if (provider.id === "nvidia" && getProviderProfile(provider).known !== false) return { temperature, chat_template_kwargs: { enable_thinking: false } };
  return { temperature, ...((provider.id === "groq" && provider.model === "openai/gpt-oss-120b") ||
    (provider.id === "cloudflare" && getProviderProfile(provider).known !== false) ? { reasoning_effort: "low" } : {}) };
};

const medicalText = /pregnan|postpartum|breastfeed|symptom|diagnos|medication|medical|diabet|allerg|cancer|blood\s*(?:pressure|test)|lab\s*(?:result|report)|беремен|вагіт|симптом|диагноз|діагноз|лекар|лікар|анализ|аналіз|давлен|тиск|діабет|диабет|аллерг|алергі|онкол|cią[żz]|objaw|diagnoz|lek[iuó]|ciśnien|cukrzyc|alerg/iu;
const hasClinicalData = (value) => {
  if (!value || typeof value !== "object") return false;
  const women = value.womenHealth ?? {};
  return Boolean((women.mode && !["none", "not_applicable"].includes(women.mode)) || women.pregnancyWeek || women.dueDate || women.lastPeriodStartDate || women.notes ||
    (value.familyLifecycleMode && value.familyLifecycleMode !== "personal") ||
    [women.symptomHistory, value.symptomHistory, value.bloodPressureHistory, value.medications, value.labs, value.allergies].some((items) => Array.isArray(items) && items.length) ||
    (value.personalDetails?.bloodGroup && value.personalDetails.bloodGroup !== "unknown"));
};
export const resolveAssistantSensitivity = ({ context = {}, profile = {}, question = "", history = [], unknownImage = false } = {}) => {
  if (unknownImage || context?.dataSensitivity === "sensitive" || hasClinicalData(context) || hasClinicalData(context?.profile) || hasClinicalData(profile)) return "sensitive";
  const textValues = [question, ...(Array.isArray(history) ? history.map((item) => item?.text) : []),
    ...[context?.memory, context?.onboarding, context?.personalDetails, profile?.assistant?.onboarding, profile?.personalDetails]
      .flatMap((value) => value && typeof value === "object" ? Object.values(value).flat() : [])];
  return textValues.some((value) => typeof value === "string" && medicalText.test(value)) ? "sensitive" : "normal";
};

const providerRuntimes = new WeakMap();
export const getProviderRuntime = (config) => {
  if (providerRuntimes.has(config)) return providerRuntimes.get(config);
  const states = new Map();
  const cooldownMs = Math.max(Number(config.assistantRetryCooldownMs) || 0, 0);
  const stateFor = (id) => {
    if (!states.has(id)) states.set(id, { lastAttemptedAtMs: null, lastSuccessAtMs: null, lastFailureAtMs: null,
      consecutiveFailures: 0, lastError: null, lastErrorCode: null, lastErrorStatus: null });
    return states.get(id);
  };
  const cooling = (provider, now = Date.now()) => {
    const state = stateFor(provider.id);
    return Boolean(state.lastFailureAtMs && state.consecutiveFailures > 0 && cooldownMs > 0 && state.lastFailureAtMs + cooldownMs > now);
  };
  const emit = (event, provider, request, reason = null) => {
    const entry = { event, requestedCapability: [...(request.capabilities ?? [])], dataSensitivity: request.dataSensitivity ?? "normal",
      provider: provider?.id ?? null, model: provider?.model && getProviderProfile(provider).known !== false ? provider.model : null, reason };
    if (config.aiDebugLogging) console.info("[ai.routing]", entry);
    try { config.onAssistantRoutingEvent?.(entry); } catch { /* Telemetry must not replace a confirmed model response. */ }
  };
  const runtime = {
    stateFor, cooling, emit,
    resolve: (request) => {
      const providers = resolveAssistantProviders(configuredAssistantProviders(config), {
        ...request, sensitiveProviders: config.assistantSensitiveProviders ?? ["google", "groq"],
      }, (event, provider, reason) => emit(event, provider, request, reason));
      const ready = [], delayed = [];
      for (const provider of providers) {
        if (cooling(provider)) { delayed.push(provider); emit("cooldown", provider, request, "technical_cooldown"); }
        else ready.push(provider);
      }
      return [...ready.filter((provider) => !getProviderProfile(provider).dynamic), ...delayed.filter((provider) => !getProviderProfile(provider).dynamic),
        ...ready.filter((provider) => getProviderProfile(provider).dynamic), ...delayed.filter((provider) => getProviderProfile(provider).dynamic)];
    },
    attempt: (provider, request) => { stateFor(provider.id).lastAttemptedAtMs = Date.now(); emit("selected", provider, request); },
    success: (provider, request) => {
      Object.assign(stateFor(provider.id), { lastAttemptedAtMs: Date.now(), lastSuccessAtMs: Date.now(), consecutiveFailures: 0,
        lastError: null, lastErrorCode: null, lastErrorStatus: null });
      emit("success", provider, request);
    },
    failure: (provider, error, request) => {
      const state = stateFor(provider.id), technical = isTechnicalProviderFailure(error), now = Date.now();
      Object.assign(state, { lastAttemptedAtMs: now, lastFailureAtMs: now, consecutiveFailures: technical ? state.consecutiveFailures + 1 : 0,
        lastError: technical ? "Provider temporarily unavailable." : "Provider request rejected or response invalid.",
        lastErrorCode: error?.code ?? "ASSISTANT_RUNTIME_FAILED", lastErrorStatus: error?.details?.status ?? null });
      emit(technical ? "fallback" : "failed", provider, request, error?.details?.status ? `http_${error.details.status}` : technical ? "timeout_or_network" : "invalid_request_or_response");
    },
  };
  providerRuntimes.set(config, runtime);
  return runtime;
};

export const normalizeText = (value, { maxLength = 600, fallback = "" } = {}) => {
  const nextValue = String(value ?? "").trim().replace(/\s+/g, " ");
  return nextValue ? nextValue.slice(0, maxLength) : fallback;
};

const formatList = (value) =>
  Array.isArray(value) && value.length > 0 ? value.join(", ") : "none";

const formatPersonality = (personality) =>
  personality
    ? `warmth ${personality.warmth}, humor ${personality.humor}, strictness ${personality.strictness}, motivation ${personality.motivation}`
    : "warmth 0.9, humor 0.4, strictness 0.2, motivation 0.8";

const formatDailyContextLine = (context) => {
  const dailyContext = context.dailyContext;

  if (!dailyContext) {
    return "- Daily context engine: unavailable";
  }

  return [
    `- Daily context engine: focus ${dailyContext.primaryFocus}, suggested meal ${dailyContext.suggestedMealType}, nudge tone ${dailyContext.nudgeTone}`,
    `- Today vs yesterday: ${Math.round(dailyContext.today?.calories ?? 0)} kcal / ${Math.round(
      dailyContext.today?.protein ?? 0
    )} g protein today, ${Math.round(dailyContext.yesterday?.calories ?? 0)} kcal / ${Math.round(
      dailyContext.yesterday?.protein ?? 0
    )} g protein yesterday`,
    `- Daily gaps: ${Math.round(dailyContext.gaps?.calories ?? 0)} kcal, ${Math.round(
      dailyContext.gaps?.protein ?? 0
    )} g protein, ${Math.round(dailyContext.gaps?.fiber ?? 0)} g fiber, ${Math.round(
      dailyContext.gaps?.waterMl ?? 0
    )} ml water`,
    `- Behavior patterns: ${formatList(dailyContext.patterns)}`,
  ].join("\n");
};

const formatPromptContextLine = (context) => {
  const promptContext = context.promptContext;

  if (!promptContext) {
    return "- Assistant prompt context: unavailable";
  }

  const capabilities = Array.isArray(promptContext.capabilities)
    ? promptContext.capabilities
        .slice(0, 6)
        .map((capability) => {
          const duties = formatList(capability.duties);
          return `${capability.id}: ${capability.description || "no description"} [${duties}]`;
        })
        .join("; ")
    : "none";
  const defaultAction = promptContext.defaultAction
    ? `${promptContext.defaultAction.label} -> ${promptContext.defaultAction.route}`
    : "none";

  return [
    `- Assistant prompt context: ${promptContext.screenName ?? "Unknown"} / area ${
      promptContext.area ?? "unknown"
    } / tone ${promptContext.tone ?? "supportive"}`,
    `- Assistant duties on this screen: ${formatList(promptContext.duties)}`,
    `- Assistant capabilities on this screen: ${capabilities || "none"}`,
    `- Assistant default action on this screen: ${defaultAction}`,
  ].join("\n");
};

const formatWomenHealthLine = (context) => {
  const womenHealth = context.womenHealth ?? {};
  const hasWomenHealthContext =
    Boolean(womenHealth.mode && womenHealth.mode !== "none") ||
    (womenHealth.pregnancyWeek !== null && womenHealth.pregnancyWeek !== undefined) ||
    Boolean(womenHealth.dueDate) ||
    Boolean(womenHealth.lastPeriodStartDate) ||
    Boolean(womenHealth.notes) ||
    (Array.isArray(womenHealth.symptomHistory) && womenHealth.symptomHistory.length > 0);
  const mode =
    hasWomenHealthContext && womenHealth.mode && womenHealth.mode !== "none"
      ? womenHealth.mode
      : "not_applicable";

  if (mode === "not_applicable") {
    return "- Women health mode: not applicable";
  }

  return [
    `- Women health mode: ${mode}`,
    `- Pregnancy week: ${womenHealth.pregnancyWeek ?? "unknown"}`,
    `- Pregnancy doctor confirmed: ${womenHealth.doctorConfirmed ? "yes" : "no"}`,
    `- Pregnancy due date: ${womenHealth.dueDate ?? "unknown"}`,
    `- Women health note: ${womenHealth.notes || "none"}`,
    "- Women health safety: do not prescribe medication, supplements, dosages, pregnancy diets, or clinical decisions; recommend clinician guidance for medical questions.",
  ].join("\n");
};

const buildContextBlock = (context) =>
  [
    "CURRENT_CONTEXT:",
    `language: ${context.language ?? "uk"}`,
    `channel: ${context.interactionChannel ?? "web"}`,
    `screen: ${context.screen ?? "unknown"}`,
    `goal: ${context.goal ?? "maintain"}`,
    `weightGoal: ${context.profile?.goal ?? context.goal ?? "maintain"}`,
    `activityLevel: ${context.profile?.activityLevel ?? "unknown"}`,
    `dietStyle: ${context.profile?.dietStyle ?? "balanced"}`,
    `currentCalories: ${Math.round(
      context.nutritionState?.caloriesConsumed ?? context.caloriesConsumed ?? 0
    )}`,
    `currentProtein: ${Math.round(
      context.nutritionState?.proteinConsumed ?? context.proteinConsumed ?? 0
    )}`,
    `waterToday: ${Math.round(
      context.nutritionState?.waterConsumedMl ?? context.waterConsumedMl ?? 0
    )} / ${Math.round(context.nutritionState?.waterTargetMl ?? context.waterTargetMl ?? 0)} ml`,
    `streakDays: ${context.motivation?.level ?? 1}`,
    `recentMeals: ${context.mealEntriesToday ?? 0} entries today`,
    `lastWorkout: ${context.profile?.lastWorkout ?? "unknown"}`,
    `companionMood: ${context.memory?.lastMood ?? "unknown"}`,
    `memorySummary: goals=${formatList(context.memory?.goals)}; struggles=${formatList(
      context.memory?.struggles
    )}; habits=${formatList(context.memory?.habits)}`,
    `assistantMode: ${context.promptContext?.area ?? context.screen ?? "assistant"}`,
    `familyLifecycleMode: ${
      context.familyLifecycleMode ?? context.profile?.familyLifecycleMode ?? "personal"
    }`,
    `womenHealthMode: ${
      context.womenHealth?.mode && context.womenHealth.mode !== "none"
        ? context.womenHealth.mode
        : "not_applicable"
    }`,
    "",
    "Expanded Smart Nutrition context:",
    `- Current app screen: ${context.screen ?? "unknown"} (${context.currentPath ?? "/"})`,
    `- Interaction channel: ${context.interactionChannel ?? "web"}`,
    formatPromptContextLine(context),
    `- User: ${context.userName}`,
    `- Family lifecycle mode: ${
      context.familyLifecycleMode ?? context.profile?.familyLifecycleMode ?? "personal"
    }`,
    `- Goal: ${context.goal}`,
    `- Diet style: ${context.profile?.dietStyle ?? "balanced"}`,
    `- Onboarding preferred name: ${context.onboarding?.preferredName ?? "unknown"}`,
    `- Onboarding goal note: ${context.onboarding?.primaryGoalNote ?? "none"}`,
    `- Onboarding selected goals: ${formatList(context.onboarding?.goalSelections)}`,
    `- Onboarding friction: ${context.onboarding?.mainFriction ?? "unknown"}`,
    `- Onboarding all frictions: ${formatList(context.onboarding?.mainFrictions)}`,
    `- Onboarding motivation style: ${context.onboarding?.motivationStyle ?? "gentle"}`,
    `- Onboarding support styles: ${formatList(context.onboarding?.motivationStyles)}`,
    `- Onboarding support note: ${context.onboarding?.supportNote ?? "none"}`,
    `- Structured profile: goal ${context.profile?.goal ?? context.goal}, latest weight ${Number(
      context.profile?.latestWeight ?? context.latestWeight
    ).toFixed(1)} kg, weekly check-in due ${
      context.profile?.weeklyCheckInDue ? "yes" : "no"
    }`,
    `- Nutrition state: ${Math.round(
      context.nutritionState?.caloriesConsumed ?? context.caloriesConsumed
    )} / ${Math.round(
      context.nutritionState?.dailyCalories ?? context.dailyCalories
    )} kcal, protein ${Math.round(
      context.nutritionState?.proteinConsumed ?? context.proteinConsumed
    )} / ${Math.round(
      context.nutritionState?.proteinTarget ?? context.proteinTarget
    )} g, water ${Math.round(
      context.nutritionState?.waterConsumedMl ?? context.waterConsumedMl
    )} / ${Math.round(context.nutritionState?.waterTargetMl ?? context.waterTargetMl)} ml`,
    `- Behavior: ${context.behavior?.mealEntriesToday ?? context.mealEntriesToday} meal entries today, water logged ${
      context.behavior?.waterLoggedToday ? "yes" : "no"
    }, ${context.behavior?.openMotivationTasks ?? context.motivation.openTasks} open motivation tasks`,
    formatDailyContextLine(context),
    `- Daily calories target: ${Math.round(context.dailyCalories)} kcal`,
    `- Calories consumed today: ${Math.round(context.caloriesConsumed)} kcal`,
    `- Calories remaining today: ${Math.round(context.caloriesRemaining)} kcal`,
    `- Protein today: ${Math.round(context.proteinConsumed)} / ${Math.round(context.proteinTarget)} g`,
    `- Fat today: ${Math.round(context.fatConsumed)} g`,
    `- Carbs today: ${Math.round(context.carbsConsumed)} g`,
    `- Logged meal entries today: ${context.mealEntriesToday}`,
    `- Water today: ${Math.round(context.waterConsumedMl)} / ${Math.round(context.waterTargetMl)} ml`,
    `- Latest weight: ${context.latestWeight.toFixed(1)} kg`,
    `- Weight trend change: ${context.weightChangeKg.toFixed(1)} kg`,
    `- Weekly body check-in due: ${context.weeklyCheckInDue ? "yes" : "no"}`,
    `- Assistant role/tone: ${context.assistantRole} / ${context.assistantTone}`,
    `- Humor enabled: ${context.humorEnabled ? "yes" : "no"}`,
    `- Assistant personality: ${formatPersonality(context.assistantPersonality)}`,
    `- Communication style: ${context.communicationStyle}`,
    `- Assistant memory personality: ${formatPersonality(
      context.memory?.personality ?? context.assistantPersonality
    )}`,
    `- Assistant memory goals: ${formatList(context.memory?.goals)}`,
    `- Assistant remembered favorite foods: ${formatList(context.memory?.favoriteFoods)}`,
    `- Assistant memory struggles: ${formatList(context.memory?.struggles)}`,
    `- Assistant memory habits: ${formatList(context.memory?.habits)}`,
    `- Assistant memory motivation triggers: ${formatList(
      context.memory?.motivationTriggers
    )}`,
    `- Assistant memory last mood: ${context.memory?.lastMood ?? "unknown"}`,
    `- Assistant memory recent problems: ${formatList(context.memory?.recentProblems)}`,
    `- Blood group: ${context.personalDetails?.bloodGroup ?? "unknown"}`,
    `- Eye color: ${context.personalDetails?.eyeColor ?? "unknown"}`,
    `- Relationship status: ${context.personalDetails?.relationshipStatus ?? "prefer_not"}`,
    `- Support system: ${context.personalDetails?.supportSystem ?? "self"}`,
    `- Pet companion: ${context.personalDetails?.petCompanion ?? "none"}`,
    formatWomenHealthLine(context),
    `- Coach insight: ${context.coachPrimaryInsight}`,
    `- Coach score: ${context.coach.score}/100`,
    `- Coach weekly averages: ${Math.round(context.coach.averageCalories)} kcal, ${Math.round(
      context.coach.averageProtein
    )} g protein, ${Math.round(context.coach.averageWater)} ml water, ${Math.round(
      context.coach.averageFiber
    )} g fiber, ${context.coach.averageMeals.toFixed(
      1
    )} meals`,
    `- Coach targets: ${Math.round(context.coach.calorieTarget)} kcal, ${Math.round(
      context.coach.proteinTarget
    )} g protein, ${Math.round(context.coach.waterTarget)} ml water, ${Math.round(
      context.coach.fiberTarget
    )} g fiber`,
    `- Breakfast skipped days: ${context.coach.breakfastSkippedDays}`,
    `- Weight change: ${context.coach.weightChange.toFixed(1)} kg`,
    `- Motivation: ${context.motivation.points} points, level ${context.motivation.level}, ${context.motivation.completedTasks} completed tasks, ${context.motivation.openTasks} open tasks`,
  ].join("\n");

const buildQuestionBlock = ({ question, quickQuestionId }) =>
  [quickQuestionId ? `Quick question id: ${quickQuestionId}` : null, `User question: ${question}`]
    .filter(Boolean)
    .join("\n");

export const buildOpenAiCompatibleMessages = ({
  context,
  history,
  question,
  quickQuestionId,
}) => [
  {
    role: "system",
    content: buildAssistantSystemPrompt(context),
  },
  {
    role: "system",
    content: buildContextBlock(context),
  },
  ...history.map((message) => ({
    role: message.role === "assistant" ? "assistant" : "user",
    content: normalizeText(message.text, { maxLength: 2_000 }),
  })),
  {
    role: "user",
    content: buildQuestionBlock({ question, quickQuestionId }),
  },
];

export const buildGoogleSystemInstruction = (context) =>
  `${buildAssistantSystemPrompt(context)}\n\n${buildContextBlock(context)}`;

export const buildGoogleNativeContents = ({ history, question, quickQuestionId }) => [
  ...history.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts: [
      {
        text: normalizeText(message.text, { maxLength: 2_000 }),
      },
    ],
  })),
  {
    role: "user",
    parts: [
      {
        text: buildQuestionBlock({ question, quickQuestionId }),
      },
    ],
  },
];

const unwrapProviderPayload = (payload) => (Array.isArray(payload) ? payload[0] ?? null : payload);

export const extractAssistantText = (payload) => {
  const resolvedPayload = unwrapProviderPayload(payload);

  if (typeof resolvedPayload?.output_text === "string" && resolvedPayload.output_text.trim()) {
    return resolvedPayload.output_text.trim();
  }

  const chatCompletionContent = resolvedPayload?.choices?.[0]?.message?.content;

  if (typeof chatCompletionContent === "string" && chatCompletionContent.trim()) {
    return chatCompletionContent.trim();
  }

  if (Array.isArray(chatCompletionContent)) {
    const text = chatCompletionContent
      .map((part) => {
        if (typeof part === "string") {
          return part;
        }

        if (typeof part?.text === "string") {
          return part.text;
        }

        return "";
      })
      .join("\n")
      .trim();

    if (text) {
      return text;
    }
  }

  const googleParts = resolvedPayload?.candidates?.[0]?.content?.parts;

  if (Array.isArray(googleParts)) {
    const text = googleParts
      .map((part) => (typeof part?.text === "string" ? part.text : ""))
      .join("\n")
      .trim();

    if (text) {
      return text;
    }
  }

  return "";
};

const extractProviderMessage = (payload) =>
  normalizeText(
    unwrapProviderPayload(payload)?.error?.message ?? unwrapProviderPayload(payload)?.message,
    {
      maxLength: 240,
      fallback: null,
    }
  ) ?? null;

export const createProviderError = (provider, status, payload) => {
  const providerCode = Number(payload?.errors?.[0]?.code ?? payload?.error?.code);
  const cloudflareStatuses = new Map([[3007, 408], [3008, 408], [3036, 429], [3040, 429],
    [5007, 400], [5004, 400], [3003, 400], [5018, 403], [5016, 403], [3023, 403], [3041, 403], [5035, 403], [3042, 404]]);
  const resolvedStatus = provider.id === "cloudflare" ? cloudflareStatuses.get(providerCode) ?? status : status;
  return new AssistantApiError(
    "ASSISTANT_RUNTIME_FAILED",
    "The remote assistant provider returned an error.",
    {
      providerId: provider.id,
      providerLabel: provider.label,
      providerModel: provider.model,
      providerBaseUrl: provider.baseUrl,
      status: resolvedStatus,
      providerMessage: extractProviderMessage(payload),
    }
  );
};
