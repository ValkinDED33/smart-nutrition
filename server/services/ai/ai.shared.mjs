import { AssistantApiError } from "../../lib/domain.mjs";
import { buildAssistantSystemPrompt } from "./assistantOrchestrationPrompt.mjs";

export const DEFAULT_PROVIDER_MAX_TOKENS = 512;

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

export const createProviderError = (provider, status, payload) =>
  new AssistantApiError(
    "ASSISTANT_RUNTIME_FAILED",
    "The remote assistant provider returned an error.",
    {
      providerId: provider.id,
      providerLabel: provider.label,
      providerModel: provider.model,
      providerBaseUrl: provider.baseUrl,
      status,
      providerMessage: extractProviderMessage(payload),
    }
  );
