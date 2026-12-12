import { useCallback, useRef, useState } from "react";
import { useDispatch } from "react-redux";
import type { AppDispatch } from "../../app/store";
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
};

export const resolveWaterCloudActionErrorMessage = (
  error: unknown,
  copy: WaterCloudActionCopy
) => {
  if (error instanceof WaterStateConflictError) {
    return (error.recovered ? copy.saveConflict : copy.saveConflictRecoveryFailed) ?? copy.saveFailed;
  }
  return error instanceof Error && error.message === WATER_SAVE_IN_PROGRESS_ERROR
    ? copy.saveInProgress
    : copy.saveFailed;
};

export const useWaterCloudAction = (copy: WaterCloudActionCopy) => {
  const dispatch = useDispatch<AppDispatch>();
  const failedWaterRef = useRef<WaterState | null>(null);
  const savingRef = useRef(false);
  const requiresReloadRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [requiresReload, setRequiresReload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasRetry, setHasRetry] = useState(false);

  const runWaterStateSave = useCallback(
    async (
      nextWater: WaterState,
      { surfaceFailure = true }: WaterSaveOptions = {}
    ) => {
      if (requiresReloadRef.current) {
        const reloadError = new WaterStateConflictError(false);
        if (surfaceFailure) setError(resolveWaterCloudActionErrorMessage(reloadError, copy));
        throw reloadError;
      }
      if (savingRef.current) {
        const inProgressError = new Error(WATER_SAVE_IN_PROGRESS_ERROR);
        if (surfaceFailure) {
          setError(resolveWaterCloudActionErrorMessage(inProgressError, copy));
        }
        throw inProgressError;
      }

      savingRef.current = true;
      setSaving(true);
      setError(null);
      setHasRetry(false);
      failedWaterRef.current = null;

      try {
        const result = await saveWaterStateToCloud(dispatch, nextWater);
        hydrateCanonicalCompanion(dispatch, result.companion);
        dispatch(replaceWaterState(nextWater));
        failedWaterRef.current = null;
        setError(null);
        return nextWater;
      } catch (caughtError) {
        if (caughtError instanceof WaterStateConflictError && !caughtError.recovered) {
          requiresReloadRef.current = true;
          setRequiresReload(true);
        }
        if (surfaceFailure && !(caughtError instanceof WaterStateConflictError)) {
          failedWaterRef.current = nextWater;
          setHasRetry(true);
        }
        if (surfaceFailure || requiresReloadRef.current) {
          setError(resolveWaterCloudActionErrorMessage(caughtError, copy));
        }
        throw caughtError;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [copy, dispatch]
  );

  const retryLastWaterSave = useCallback(async () => {
    const pendingWater = failedWaterRef.current;

    if (!pendingWater) {
      return null;
    }

    return runWaterStateSave(pendingWater);
  }, [runWaterStateSave]);

  const clearError = useCallback(() => {
    if (!requiresReloadRef.current) setError(null);
  }, []);

  return {
    saving,
    requiresReload,
    error,
    hasError: error !== null,
    hasRetry,
    runWaterStateSave,
    retryLastWaterSave,
    clearError,
  };
};
