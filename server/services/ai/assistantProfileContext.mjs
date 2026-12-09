import { AssistantApiError } from "../../lib/domain.mjs";

const object = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const text = (value, limit = 500) => typeof value === "string" ? value.trim().slice(0, limit) : "";
const list = (value, allowed) => [...new Set((Array.isArray(value) ? value : []).map((item) => text(item)).filter((item) => item && (!allowed || allowed.has(item))))].slice(0, 16);
const frictions = new Set(["unknown", "emotional_eating", "chaotic_schedule", "evening_snacking", "low_energy", "social_pressure"]);
const styles = new Set(["gentle", "direct", "energetic"]);

export const loadCanonicalAssistantProfile = async (stateService, user) => {
  try {
    const profile = await stateService?.getProfileState?.(user) ?? null;
    if (!profile) return null;
    const confirmed = { ...profile };
    delete confirmed.onboardingDraft;
    return confirmed;
  }
  catch { throw new AssistantApiError("ASSISTANT_CONTEXT_UNAVAILABLE", "Saved assistant context is unavailable."); }
};

export const normalizeAssistantOnboardingContext = (input) => {
  const value = object(input);
  const mainFriction = frictions.has(value.mainFriction) ? value.mainFriction : "unknown";
  const motivationStyle = styles.has(value.motivationStyle) ? value.motivationStyle : "gentle";
  return { preferredName: text(value.preferredName, 60), primaryGoalNote: text(value.primaryGoalNote),
    goalSelections: list(value.goalSelections), mainFriction,
    mainFrictions: list(value.mainFrictions, frictions).length ? list(value.mainFrictions, frictions) : [mainFriction],
    motivationStyle, motivationStyles: list(value.motivationStyles, styles).length ? list(value.motivationStyles, styles) : [motivationStyle],
    supportNote: text(value.supportNote), completedAt: text(value.completedAt, 40) || null };
};

export const withCanonicalAssistantProfile = (context, profile, user) => {
  if (!profile) return { ...object(context), onboarding: normalizeAssistantOnboardingContext(context?.onboarding) };
  const assistant = object(profile.assistant), onboarding = normalizeAssistantOnboardingContext(assistant.onboarding);
  return { ...object(context), onboarding,
    userName: onboarding.preferredName || user?.name || "",
    goal: profile.goal ?? user?.goal ?? "maintain", dietStyle: profile.dietStyle ?? "balanced",
    assistantName: text(assistant.name || assistant.assistantName, 40),
    assistantRole: assistant.role ?? "assistant", assistantTone: assistant.tone ?? "gentle",
    humorEnabled: assistant.humorEnabled === true,
    assistantPersonality: undefined, communicationStyle: undefined,
    personalDetails: profile.personalDetails, womenHealth: profile.womenHealth,
    familyLifecycleMode: profile.familyLifecycleMode,
    memory: undefined,
  };
};

export const assistantProfileMemoryView = (profile) => {
  const assistant = object(profile?.assistant), onboarding = normalizeAssistantOnboardingContext(assistant.onboarding);
  return { assistantName: text(assistant.name || assistant.assistantName, 40),
    goals: list([profile?.goal, onboarding.primaryGoalNote, ...onboarding.goalSelections]),
    struggles: list([...onboarding.mainFrictions.filter((item) => item !== "unknown"), onboarding.supportNote]),
    supportStyles: onboarding.motivationStyles, preferredName: onboarding.preferredName };
};

export const personalizedAssistantFollowUps = (base = [], onboarding) => {
  const friction = onboarding?.mainFriction !== "unknown" ? onboarding?.mainFriction : onboarding?.mainFrictions?.find((item) => item !== "unknown");
  const next = friction === "emotional_eating" || friction === "social_pressure" ? "motivation_focus"
    : friction === "chaotic_schedule" || friction === "evening_snacking" ? "next_meal"
      : friction === "low_energy" ? "coach_focus" : null;
  return next ? [...new Set([next, ...base])].slice(0, 3) : base;
};

export const personalizeConfirmedAgentReply = (reply, onboarding, language, ok) => {
  if (!ok || !onboarding?.completedAt || onboarding.motivationStyle === "direct") return reply;
  const energetic = onboarding.motivationStyle === "energetic";
  const lead = language === "en" ? energetic ? "Let's keep moving." : "One step at a time."
    : language === "pl" ? energetic ? "Działamy dalej." : "Krok po kroku."
      : energetic ? "Рухаємось далі." : "Крок за кроком.";
  return `${lead}\n${reply}`;
};
