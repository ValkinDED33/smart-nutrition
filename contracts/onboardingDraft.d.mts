import type { OnboardingDraft, OnboardingDraftAnswers } from "../src/domain/profile/types";
export const onboardingDraftSteps: readonly string[];
export function normalizeOnboardingDraftAnswers(value: unknown): Partial<OnboardingDraftAnswers>;
export function normalizeOnboardingDraft(value: unknown, ownerUserId?: string): OnboardingDraft | null;
