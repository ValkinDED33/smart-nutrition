import type { AppLanguage } from "./i18n";
import type {
  AssistantOnboardingProfile,
  AssistantRole,
  AssistantTone,
  DietStyle,
  MotivationState,
  PersonalProfileDetails,
  WomenHealthState,
} from "./profile";
import type {
  NutritionCoachAnalysis,
  NutritionCoachInsightCode,
} from "@domain/meal/nutritionCoach";
import type { DailyContext } from "@domain/meal/dailyContext";
import type { Gender, Goal } from "./user";

type AssistantRuntimeMode = "guided" | "remote-cloud" | "agent-action";

type AssistantScreenId =
  | "dashboard"
  | "food"
  | "recipes"
  | "community"
  | "progress"
  | "profile"
  | "coach"
  | "admin"
  | "water"
  | "unknown";

export interface AssistantScreenContext {
  screen: AssistantScreenId;
  currentPath: string;
}

export interface AssistantPersonality {
  warmth: number;
  humor: number;
  strictness: number;
  motivation: number;
}

export type AssistantCommunicationStyle =
  | "supportive"
  | "strict"
  | "energetic"
  | "calm"
  | "scientific";

export interface AssistantMemory {
  userId?: string;
  assistantName: string;
  personality: AssistantPersonality;
  communicationStyle: AssistantCommunicationStyle | string;
  goals: string[];
  struggles: string[];
  habits: string[];
  motivationTriggers: string[];
  lastMood: string | null;
  recentProblems: string[];
}

interface AssistantPromptCapabilityContext {
  id: string;
  area: string;
  duties: string[];
  description: string;
  entryRoute: string | null;
}

interface AssistantPromptActionContext {
  label: string;
  route: string;
}

export interface AssistantPromptContext {
  area: string;
  screenName: string;
  duties: string[];
  tone: string;
  capabilities: AssistantPromptCapabilityContext[];
  defaultAction: AssistantPromptActionContext | null;
  currentRoute: string;
  summary: string;
}

export type AssistantQuickQuestionId =
  | "day_status"
  | "protein_help"
  | "water_help"
  | "weight_help"
  | "next_meal"
  | "coach_focus"
  | "motivation_focus";

export interface AssistantRuntimeContext {
  language: AppLanguage;
  screen: AssistantScreenId;
  currentPath: string;
  userName: string;
  gender: Gender | null;
  goal: Goal;
  dietStyle: DietStyle;
  dailyCalories: number;
  caloriesConsumed: number;
  caloriesRemaining: number;
  proteinConsumed: number;
  proteinTarget: number;
  fatConsumed: number;
  carbsConsumed: number;
  mealEntriesToday: number;
  waterConsumedMl: number;
  waterTargetMl: number;
  latestWeight: number;
  weightChangeKg: number;
  weeklyCheckInDue: boolean;
  assistantName: string;
  assistantRole: AssistantRole;
  assistantTone: AssistantTone;
  humorEnabled: boolean;
  assistantPersonality: AssistantPersonality;
  communicationStyle: AssistantCommunicationStyle;
  personalDetails: PersonalProfileDetails;
  womenHealth: WomenHealthState;
  motivation: MotivationState;
  coach: NutritionCoachAnalysis;
  coachPrimaryInsight: NutritionCoachInsightCode;
  dailyContext: DailyContext;
  profile: {
    goal: Goal;
    dietStyle: DietStyle;
    latestWeight: number;
    weeklyCheckInDue: boolean;
  };
  nutritionState: {
    dailyCalories: number;
    caloriesConsumed: number;
    caloriesRemaining: number;
    proteinConsumed: number;
    proteinTarget: number;
    fatConsumed: number;
    carbsConsumed: number;
    waterConsumedMl: number;
    waterTargetMl: number;
  };
  behavior: {
    mealEntriesToday: number;
    waterLoggedToday: boolean;
    openMotivationTasks: number;
    completedMotivationTasks: number;
  };
  onboarding: AssistantOnboardingProfile;
  memory: AssistantMemory;
  promptContext: AssistantPromptContext;
}

export interface AssistantQuestionInput {
  question: string;
  context: AssistantRuntimeContext;
  quickQuestionId?: AssistantQuickQuestionId | null;
}

export interface SavedAssistantMemory {
  userId: string;
  revision: number;
  enabled: boolean;
  goals: string[];
  struggles: string[];
  habits: string[];
  motivationTriggers: string[];
  favoriteFoods: string[];
  recentProblems: string[];
  updatedAt: string | null;
}

export interface AssistantMemoryView {
  memory: SavedAssistantMemory;
  profileContext: { assistantName: string; preferredName: string; goals: string[]; struggles: string[]; supportStyles: string[] };
}

export type AssistantMemoryPatch = Pick<SavedAssistantMemory, "revision"> & { expectedUserId?: string } & Partial<Pick<SavedAssistantMemory,
  "enabled" | "goals" | "struggles" | "habits" | "motivationTriggers" | "favoriteFoods">>;

export interface AssistantRuntimeResponse {
  text: string;
  mode: AssistantRuntimeMode;
  followUpQuestionIds: AssistantQuickQuestionId[];
  actions?: AssistantRuntimeAction[];
}

export interface AssistantRuntimeAction {
  id: string;
  ok: boolean;
  resultType: string | null;
  code?: string | null;
  targetRoute?: string | null;
  targetSurface?: "scanner" | "photo_meal" | "food" | null;
  receipt?: AssistantRuntimeActionReceipt | null;
}

export interface AssistantRuntimeActionReceipt {
  id: string;
  status: "confirmed" | "failed";
  confirmed: boolean;
  source: "backend";
  resultType: string | null;
  code: string | null;
  message: string | null;
  targetRoute: string | null;
  targetSurface: "scanner" | "photo_meal" | "food" | null;
  retryable: boolean;
}

export interface AssistantConversationMessage {
  id: string;
  role: "assistant" | "user";
  text: string;
  mode?: AssistantRuntimeMode;
  followUpQuestionIds?: AssistantQuickQuestionId[];
  actions?: AssistantRuntimeAction[];
  createdAt?: string;
}

export interface AssistantRuntimeStatusProvider {
  id: string;
  label: string;
  model: string | null;
  baseUrl: string | null;
  priority: number;
  primary: boolean;
  coolingDown: boolean;
  coolingDownUntil: string | null;
  lastAttemptedAt: string | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  consecutiveFailures: number;
  lastError: string | null;
  lastErrorCode: string | null;
  lastErrorStatus: number | null;
}

export interface AssistantRuntimeStatus {
  configured: boolean;
  providerCount: number;
  fallbackEnabled: boolean;
  model: string | null;
  baseUrl: string | null;
  primaryProviderId: string | null;
  primaryProviderLabel: string | null;
  memoryMessageLimit: number;
  retryCooldownMs: number;
  providers: AssistantRuntimeStatusProvider[];
}

export const assistantQuickQuestionIds: AssistantQuickQuestionId[] = [
  "day_status",
  "protein_help",
  "water_help",
  "weight_help",
  "next_meal",
  "coach_focus",
  "motivation_focus",
];

export const isAssistantQuickQuestionId = (
  value: unknown
): value is AssistantQuickQuestionId =>
  assistantQuickQuestionIds.includes(value as AssistantQuickQuestionId);
