import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import type { AppDispatch, RootState } from "../../app/store";
import { createRemoteProfileSaveScope, type RemoteProfileSaveScope } from "@shared/api/auth";
import { useCurrentDate } from "@shared/lib/useCurrentDate";
import { createWaterDayKey } from "./waterModel";
import { replaceWaterState, type WaterState } from "./waterSlice";
import { saveWaterStateToCloud, WaterStateConflictError } from "./waterCloudSync";
import { hydrateCanonicalCompanion } from "../companion/companionCloudSync";

const WATER_SAVE_IN_PROGRESS_ERROR = "Cloud water save is already in progress.";

type WaterSaveOptions = {
  surfaceFailure?: boolean;
};

type WaterCloudActionCopy = {
  saveFailed: string;
  saveInProgress: string;
  saveConflict?: string;
  saveConflictRecoveryFailed?: string;
  saveRetryExpired?: string;
};

export class WaterRetryExpiredError extends Error {
  constructor() { super("Water data or day changed before retry."); this.name = "WaterRetryExpiredError"; }
}

type WaterSession = { ownerId: string | undefined };
type WaterControl = {
  session: WaterSession;
  active: boolean;
  saving: boolean;
  requiresReload: boolean;
  failed: { water: WaterState; baseline: WaterState; day: string; scope: RemoteProfileSaveScope } | null;
};
const EMPTY_FEEDBACK = { saving: false, requiresReload: false, error: null as string | null, hasRetry: false,
  retryBaseline: null as WaterState | null, retryDay: null as string | null };

export const resolveWaterCloudActionErrorMessage = (
  error: unknown,
  copy: WaterCloudActionCopy
) => {
  if (error instanceof WaterRetryExpiredError) return copy.saveRetryExpired ?? copy.saveFailed;
  if (error instanceof WaterStateConflictError) {
    return (error.recovered ? copy.saveConflict : copy.saveConflictRecoveryFailed) ?? copy.saveFailed;
  }
  return error instanceof Error && error.message === WATER_SAVE_IN_PROGRESS_ERROR
    ? copy.saveInProgress
    : copy.saveFailed;
};

export const useWaterCloudAction = (copy: WaterCloudActionCopy) => {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const ownerId = useSelector((state: RootState) => state.auth.user?.id);
  const water = useSelector((state: RootState) => state.water);
  const now = useCurrentDate();
  const session = useMemo(() => ({ ownerId }), [ownerId]);
  const controlRef = useRef<WaterControl | null>(null);
  const [feedback, setFeedback] = useState({ ...EMPTY_FEEDBACK, session: null as WaterSession | null });
  const visible = feedback.session === session ? feedback : EMPTY_FEEDBACK;
  const retryExpired = visible.hasRetry && (visible.retryBaseline !== water || visible.retryDay !== createWaterDayKey(now));
  const error = retryExpired ? copy.saveRetryExpired ?? copy.saveFailed : visible.error;

  useEffect(() => {
    const control: WaterControl = { session, active: true, saving: false, requiresReload: false, failed: null };
    controlRef.current = control;
    return () => { control.active = false; control.failed = null; };
  }, [session]);

  const isCurrentControl = useCallback((control: WaterControl | null): control is WaterControl =>
    Boolean(ownerId && control?.active && control.session === session && controlRef.current === control &&
      store.getState().auth.user?.id === ownerId),
  [ownerId, session, store]);

  const runWaterStateSave = useCallback(
    async (
      nextWater: WaterState,
      { surfaceFailure = true }: WaterSaveOptions = {}
    ) => {
      const control = controlRef.current;
      if (!isCurrentControl(control) || !ownerId) throw new Error("Water action session changed.");
      if (control.requiresReload) {
        const reloadError = new WaterStateConflictError(false);
        if (surfaceFailure) setFeedback((current) => ({ ...current, session, error: resolveWaterCloudActionErrorMessage(reloadError, copy) }));
        throw reloadError;
      }
      if (control.saving) {
        const inProgressError = new Error(WATER_SAVE_IN_PROGRESS_ERROR);
        if (surfaceFailure) {
          setFeedback((current) => ({ ...current, session, error: resolveWaterCloudActionErrorMessage(inProgressError, copy) }));
        }
        throw inProgressError;
      }

      const baseline = store.getState().water;
      const day = createWaterDayKey();
      const scope = createRemoteProfileSaveScope(ownerId, undefined, () => store.getState().auth.user?.id === ownerId);
      scope.assertCurrent();
      control.saving = true;
      control.failed = null;
      setFeedback({ ...EMPTY_FEEDBACK, session, saving: true });

      try {
        const result = await saveWaterStateToCloud(dispatch, nextWater, undefined, scope);
        scope.assertCurrent();
        if (store.getState().water !== baseline) throw new WaterRetryExpiredError();
        hydrateCanonicalCompanion(dispatch, result.companion);
        dispatch(replaceWaterState(nextWater));
        if (!isCurrentControl(control)) throw new Error("Water action view changed.");
        control.failed = null;
        setFeedback({ ...EMPTY_FEEDBACK, session, saving: true });
        return nextWater;
      } catch (caughtError) {
        if (!isCurrentControl(control)) throw caughtError;
        scope.assertCurrent();
        if (caughtError instanceof WaterStateConflictError && !caughtError.recovered) {
          control.requiresReload = true;
        }
        if (surfaceFailure && !(caughtError instanceof WaterStateConflictError) && !(caughtError instanceof WaterRetryExpiredError)) {
          control.failed = { water: nextWater, baseline, day, scope };
        }
        setFeedback({ ...EMPTY_FEEDBACK, session, saving: true, requiresReload: control.requiresReload, hasRetry: control.failed !== null,
          retryBaseline: control.failed?.baseline ?? null, retryDay: control.failed?.day ?? null,
          error: surfaceFailure || control.requiresReload ? resolveWaterCloudActionErrorMessage(caughtError, copy) : null });
        throw caughtError;
      } finally {
        control.saving = false;
        if (isCurrentControl(control)) setFeedback((current) => current.session === session ? { ...current, saving: false } : current);
      }
    },
    [copy, dispatch, isCurrentControl, ownerId, session, store]
  );

  const retryLastWaterSave = useCallback(async () => {
    const control = controlRef.current;
    if (!isCurrentControl(control) || !control.failed) {
      return null;
    }
    const pending = control.failed;
    let currentSession = true;
    try { pending.scope.assertCurrent(); } catch { currentSession = false; }
    if (!currentSession || pending.baseline !== store.getState().water || pending.day !== createWaterDayKey()) {
      control.failed = null;
      const error = new WaterRetryExpiredError();
      setFeedback({ ...EMPTY_FEEDBACK, session, error: resolveWaterCloudActionErrorMessage(error, copy) });
      throw error;
    }
    return runWaterStateSave(pending.water);
  }, [copy, isCurrentControl, runWaterStateSave, session, store]);

  const clearError = useCallback(() => {
    const control = controlRef.current;
    if (isCurrentControl(control) && !control.requiresReload) {
      control.failed = null;
      setFeedback((current) => current.session === session ? { ...current, error: null, hasRetry: false } : current);
    }
  }, [isCurrentControl, session]);

  return {
    saving: visible.saving,
    requiresReload: visible.requiresReload,
    error,
    hasRetry: visible.hasRetry && !retryExpired,
    hasError: error !== null,
    runWaterStateSave,
    retryLastWaterSave,
    clearError,
  };
};
