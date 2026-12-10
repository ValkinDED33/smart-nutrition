import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { OnboardingDraftAnswers } from "@domain/profile/types";
import { createRemoteProfileSaveScope, type RemoteProfileSaveScope } from "@shared/api/auth";
import { useProfileCloudAction } from "@features/profile/useProfileCloudAction";
import { getProfileCloudActionCopy } from "@features/profile/profileCloudActionCopy";
import type { ProfileState } from "@features/profile/profileSlice";
import type { AppLanguage } from "@shared/types/i18n";
import { normalizeOnboardingDraft, normalizeOnboardingDraftAnswers, onboardingDraftSteps } from "../../../../contracts/onboardingDraft.mjs";

export const useOnboardingDraft = (userId: string, profile: ProfileState, step: string, language: AppLanguage) => {
  const lifecycle = useRef({ active: false, controller: new AbortController() });
  const scope = useMemo<RemoteProfileSaveScope>(() => {
    const owned = createRemoteProfileSaveScope(userId);
    return { ...owned, get signal() { return lifecycle.current.controller.signal; }, assertCurrent: () => {
      owned.assertCurrent();
      if (!lifecycle.current.active || lifecycle.current.controller.signal.aborted) throw new Error("Draft owner is no longer active.");
    } };
  }, [userId]);
  const action = useProfileCloudAction(getProfileCloudActionCopy(language), scope);
  const actionRef = useRef(action);
  const profileRef = useRef(profile);
  useLayoutEffect(() => { actionRef.current = action; profileRef.current = profile; }, [action, profile]);
  const pending = useRef<{ answers: Partial<OnboardingDraftAnswers>; step: string; revision: number } | null>(null);
  const revision = useRef(0);
  const running = useRef<Promise<boolean> | null>(null);
  const paused = useRef(false);
  const invalid = useRef(new Set<string>());
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">(() => normalizeOnboardingDraft(profile.onboardingDraft, userId) ? "saved" : "idle");
  const [validity, setValidity] = useState({ step, invalid: false });
  const invalidInput = validity.step === step && validity.invalid;
  const [completing, setCompleting] = useState(false);
  const stepRef = useRef(step);
  useLayoutEffect(() => { stepRef.current = step; }, [step]);
  const dirty = useRef(false);

  useEffect(() => {
    const currentLifecycle = lifecycle.current;
    const controller = new AbortController();
    currentLifecycle.active = true;
    currentLifecycle.controller = controller;
    return () => { currentLifecycle.active = false; controller.abort(); };
  }, []);

  const drain = useCallback((): Promise<boolean> => {
    if (running.current) return running.current;
    if (!pending.current) return Promise.resolve(true);
    const task = (async () => {
      while (pending.current) {
        const batch = pending.current;
        pending.current = null;
        if (profileRef.current.assistant.onboarding.completedAt) { dirty.current = false; return true; }
        const apply = (fresh: ProfileState): ProfileState => {
          if (fresh.assistant.onboarding.completedAt) return { ...fresh, onboardingDraft: null };
          const existing = normalizeOnboardingDraft(fresh.onboardingDraft, userId);
          return { ...fresh, onboardingDraft: { ownerUserId: userId, step: batch.step, updatedAt: new Date().toISOString(),
            answers: { ...existing?.answers, ...batch.answers } } };
        };
        try {
          scope.assertCurrent();
          setStatus("saving");
          const saved = await actionRef.current.runProfileStateSave(apply(profileRef.current), undefined, apply);
          scope.assertCurrent();
          if (!saved) throw new Error("Draft save was not confirmed.");
          profileRef.current = saved;
          if (saved.assistant.onboarding.completedAt) { pending.current = null; dirty.current = false; return true; }
          const confirmed = normalizeOnboardingDraft(saved.onboardingDraft, userId);
          if (!confirmed || Object.entries(batch.answers).some(([key, value]) => JSON.stringify(confirmed.answers[key as keyof OnboardingDraftAnswers]) !== JSON.stringify(value))) throw new Error("Draft save was not confirmed.");
          if (batch.revision === revision.current && !pending.current) { dirty.current = false; setStatus("saved"); }
        } catch {
          if (!lifecycle.current.active || lifecycle.current.controller.signal.aborted) return false;
          try { scope.assertCurrent(); } catch { return false; }
          const newer = pending.current as typeof batch | null;
          pending.current = { ...batch, ...newer, answers: { ...batch.answers, ...newer?.answers } };
          setStatus("error");
          return false;
        }
      }
      return true;
    })();
    running.current = task;
    void task.finally(() => { if (running.current === task) running.current = null; });
    return task;
  }, [scope, userId]);
  const enqueue = useCallback((answers: Partial<OnboardingDraftAnswers>, nextStep = stepRef.current) => {
    if (paused.current || profileRef.current.assistant.onboarding.completedAt || !onboardingDraftSteps.includes(nextStep)) return;
    revision.current += 1;
    dirty.current = true;
    pending.current = { answers: { ...pending.current?.answers, ...normalizeOnboardingDraftAnswers(answers) }, step: nextStep, revision: revision.current };
    void drain();
  }, [drain]);
  const enqueueRef = useRef(enqueue);
  const previousStep = useRef(step);
  useLayoutEffect(() => { enqueueRef.current = enqueue; }, [enqueue]);
  useEffect(() => {
    const changed = previousStep.current !== step;
    previousStep.current = step;
    invalid.current.clear();
    const saved = normalizeOnboardingDraft(profileRef.current.onboardingDraft, userId);
    if (changed && step !== "choice" && (saved || dirty.current)) enqueueRef.current({}, step);
  }, [step, userId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty.current || invalid.current.size) { event.preventDefault(); event.returnValue = ""; }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  return { scope, status, invalidInput, completing,
    edit: enqueue,
    retry: () => { void drain(); },
    reportValidity: (field: string, valid: boolean) => { if (valid) invalid.current.delete(field); else invalid.current.add(field); setValidity({ step: stepRef.current, invalid: invalid.current.size > 0 }); },
    prepareCompletion: async () => {
      paused.current = true; setCompleting(true);
      if (invalid.current.size || !(await drain())) { paused.current = false; setCompleting(false); throw new Error("Draft has unsaved changes."); }
      scope.assertCurrent();
      return profileRef.current;
    },
    completionFailed: () => { paused.current = false; setCompleting(false); },
    savedStep: normalizeOnboardingDraft(profile.onboardingDraft, userId)?.step,
  };
};
