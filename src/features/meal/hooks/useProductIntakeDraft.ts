import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import type { AppDispatch, RootState } from "@app/store";
import type { Product } from "@domain/products/types";
import type { MealEntry, MealType } from "@domain/meal/types";
import { captureRemoteStateOwner, readCachedRemoteMeta, readCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { MAX_MEAL_INTAKE_DRAFTS, normalizeMealIntakeDraftInput, type MealIntakeDraft, type MealIntakeDraftCommandBody } from "../../../../contracts/mealEntryDraft.mjs";
import { MealEntryChangedError, mutateMealIntakeDraftInCloud } from "../mealCloudSync";

type Completion = { idempotencyKey: string; draftCompletion: { draftId: string; expectedRevision: string; baseVersion: string } };
interface Input {
  product: Product;
  quantityInput: string;
  mealType: MealType;
  origin: MealEntry["origin"];
  initialDraft?: MealIntakeDraft;
  resetInput: () => void;
  onResolved?: () => void;
}
const currentVersion = () => readCachedRemoteMeta({ allowStale: true })?.updatedAt ?? readCachedRemoteSnapshot()?.updatedAt ?? "";

export const useProductIntakeDraft = ({ product, quantityInput, mealType, origin, initialDraft, resetInput, onResolved }: Input) => {
  const dispatch = useDispatch<AppDispatch>();
  const meal = useSelector((state: RootState) => state.meal);
  const [owner] = useState(captureRemoteStateOwner);
  const [intent, setIntent] = useState(() => ({ draftId: initialDraft?.draftId ?? globalThis.crypto.randomUUID(), revision: initialDraft?.revision ?? null as string | null }));
  const intentRef = useRef(intent);
  const busy = useRef(false), mounted = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"changed" | "failed" | null>(null);
  const [savedInput, setSavedInput] = useState<string | null>(initialDraft ? JSON.stringify({ product, quantityInput, mealType, origin }) : null);
  const [savedHere, setSavedHere] = useState(false);
  const input = JSON.stringify({ product, quantityInput, mealType, origin });
  const liveInput = useRef(input);
  const retry = useRef<{ key: string; body: MealIntakeDraftCommandBody; baseVersion: string } | null>(null);
  const completion = useRef<Completion | null>(null);
  useLayoutEffect(() => { liveInput.current = input; }, [input]);
  useLayoutEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const isCurrent = useCallback(() => mounted.current && !!owner.ownerUserId && owner.isCurrent() &&
    (!initialDraft || initialDraft.ownerUserId === owner.ownerUserId), [initialDraft, owner]);
  const rememberIntent = useCallback((next: typeof intent) => { intentRef.current = next; setIntent(next); }, []);

  const command = useCallback(async (operation: "save" | "discard") => {
    if (busy.current || !isCurrent()) return;
    const target = intentRef.current;
    if (operation === "discard" && !target.revision) return;
    const normalized = normalizeMealIntakeDraftInput({ product, quantityInput, mealType, origin });
    if (operation === "save" && !normalized) { setError("failed"); return; }
    const payload = { expectedRevision: target.revision, ...(operation === "save" && normalized ? { input: normalized } : {}) };
    const key = JSON.stringify({ operation, draftId: target.draftId, payload });
    if (retry.current?.key !== key) retry.current = { key, body: { ...payload, requestId: globalThis.crypto.randomUUID() }, baseVersion: currentVersion() };
    const attempt = retry.current;
    busy.current = true; setPending(true); setError(null);
    try {
      const result = await mutateMealIntakeDraftInCloud(dispatch, operation, target.draftId, attempt.body, attempt.baseVersion);
      if (!isCurrent()) return;
      if (operation === "save") {
        const saved = result.meal.intakeDrafts?.find((draft) => draft.draftId === target.draftId);
        if (!saved) throw new Error("Missing confirmed intake draft.");
        rememberIntent({ draftId: target.draftId, revision: saved.revision });
        setSavedInput(input);
        setSavedHere(true);
      } else {
        rememberIntent({ draftId: globalThis.crypto.randomUUID(), revision: null });
        setSavedInput(null);
        setSavedHere(false);
        if (liveInput.current === input) { resetInput(); onResolved?.(); }
      }
      retry.current = null; completion.current = null;
    } catch (failure) {
      if (isCurrent()) setError(failure instanceof MealEntryChangedError ? "changed" : "failed");
    } finally { busy.current = false; if (isCurrent()) setPending(false); }
  }, [dispatch, input, isCurrent, mealType, onResolved, origin, product, quantityInput, rememberIntent, resetInput]);

  // The existing feedback hook retains this action on retry, including its input snapshot.
  const prepareIntake = useCallback((clearInput: boolean, action: (extra?: Completion) => Promise<void>) => {
    const target = { ...intentRef.current };
    if (target.revision && !completion.current) completion.current = {
      idempotencyKey: `intake-draft:${target.draftId}:${target.revision}`,
      draftCompletion: { draftId: target.draftId, expectedRevision: target.revision, baseVersion: currentVersion() },
    };
    const attempt = completion.current ?? undefined;
    return async () => {
      if (busy.current || !isCurrent() || target.draftId !== intentRef.current.draftId || target.revision !== intentRef.current.revision) throw new MealEntryChangedError("Intake is no longer active.");
      busy.current = true; setPending(true); setError(null);
      try {
        await action(attempt);
        if (!isCurrent()) return;
        rememberIntent({ draftId: globalThis.crypto.randomUUID(), revision: null });
        retry.current = null; completion.current = null; setSavedInput(null); setSavedHere(false);
        if (liveInput.current === input) { if (clearInput) resetInput(); if (attempt) onResolved?.(); }
      } finally { busy.current = false; if (isCurrent()) setPending(false); }
    };
  }, [input, isCurrent, onResolved, rememberIntent, resetInput]);

  return {
    save: () => command("save"), discard: () => command("discard"), prepareIntake, pending, error,
    available: !!owner.ownerUserId && owner.isCurrent() && (!initialDraft || initialDraft.ownerUserId === owner.ownerUserId),
    hasSavedDraft: intent.revision !== null,
    confirmed: savedInput === input,
    savedHere: savedHere && savedInput === input,
    limitReached: intent.revision === null && (meal.intakeDrafts?.filter((draft) => draft.ownerUserId === owner.ownerUserId).length ?? 0) >= MAX_MEAL_INTAKE_DRAFTS,
  };
};
