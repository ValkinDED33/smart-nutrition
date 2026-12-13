import type { AppDispatch } from "@app/store";
import { isCloudStateConflict } from "@features/auth/cloudConflictRecovery";
import { pullLatestCloudSnapshot } from "@features/auth/authSlice";
import {
  createRemoteMealEntries,
  createRemoteProductIntake,
  createRemoteMealTemplate,
  deleteRemoteMealEntry,
  deleteRemoteMealProduct,
  deleteRemoteMealTemplate,
  saveRemoteMealProduct,
  syncRemoteMealState,
  type ProductIntakePayload,
} from "@shared/api/auth";
import { createRemoteProfileSaveScope, isCurrentMealMutationResult, mutateRemoteMealEntry, mutateRemoteMealIntakeDraft, type RemoteProfileSaveScope } from "@shared/api/authRemote";
import type { MealEntryDraftCommandBody, MealIntakeDraftCommandBody } from "../../../contracts/mealEntryDraft.mjs";
import { captureRemoteStateOwner, readCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { resolveCloudSyncFailureMessage } from "@shared/lib/cloudSyncErrors";
import type { MealEntry } from "@domain/meal/types";
import type { Product } from "@domain/products/types";
import type { MealState } from "./mealSlice";
import { normalizeMealState, replaceMealState } from "./mealSlice";
import { hydrateCanonicalCompanion } from "../companion/companionCloudSync";
import {
  buildMealStateAfterApplyTemplate,
  buildMealStateAfterUpdateEntry,
} from "./mealSaveModel";

type RemoteResult = Awaited<ReturnType<typeof syncRemoteMealState>>;
const MISSING_CANONICAL_MEAL_ERROR = "Backend did not return canonical meal state.";
const MEAL_SYNC_FAILED_MESSAGE = "Cloud sync could not save the latest meal data.";
const MEAL_SYNC_CONFLICT_MESSAGE =
  "Cloud data changed on another device. The latest cloud version has been loaded; please repeat the meal action.";
const MEAL_SYNC_RECOVERY_FAILED_MESSAGE =
  "Cloud data changed on another device. Refresh the diary before repeating the meal action.";

export class MealEntryChangedError extends Error {}

export const mutateMealEntryDraftInCloud = async (
  dispatch: AppDispatch,
  operation: "save" | "discard" | "apply",
  entryId: string,
  body: MealEntryDraftCommandBody,
  baseVersion: string
) => {
  try { return await runMealMutation(dispatch, (scope) => mutateRemoteMealEntry(operation, entryId, body, baseVersion, scope)); }
  catch (error) {
    if (error instanceof Error && [MEAL_SYNC_CONFLICT_MESSAGE, MEAL_SYNC_RECOVERY_FAILED_MESSAGE].includes(error.message)) throw new MealEntryChangedError(error.message);
    throw error;
  }
};

export const mutateMealIntakeDraftInCloud = async (
  dispatch: AppDispatch,
  operation: "save" | "discard",
  draftId: string,
  body: MealIntakeDraftCommandBody,
  baseVersion: string
) => {
  try { return await runMealMutation(dispatch, (scope) => mutateRemoteMealIntakeDraft(operation, draftId, body, baseVersion, scope)); }
  catch (error) {
    if (error instanceof Error && [MEAL_SYNC_CONFLICT_MESSAGE, MEAL_SYNC_RECOVERY_FAILED_MESSAGE].includes(error.message)) throw new MealEntryChangedError(error.message);
    throw error;
  }
};

const getMealSyncErrorMessage = (result: RemoteResult) =>
  resolveCloudSyncFailureMessage({
    code: result.code,
    message: result.message,
    conflictMessage: MEAL_SYNC_CONFLICT_MESSAGE,
    fallbackMessage: MEAL_SYNC_FAILED_MESSAGE,
  });

const requireConfirmedMealState = (result: RemoteResult): MealState => {
  if (!result.meal) throw new Error(MISSING_CANONICAL_MEAL_ERROR);
  return result.meal as MealState;
};

const runMealMutation = async <T extends RemoteResult>(
  dispatch: AppDispatch,
  operation: (scope: RemoteProfileSaveScope) => Promise<T>
): Promise<T & { meal: MealState }> => {
  const ownerId = captureRemoteStateOwner().ownerUserId;
  if (!ownerId) throw new Error(MEAL_SYNC_FAILED_MESSAGE);
  const scope = createRemoteProfileSaveScope(ownerId);
  scope.assertCurrent();
  const result = await operation(scope);
  scope.assertCurrent();

  if (!result.ok || !isCurrentMealMutationResult(result)) {
    if (isCloudStateConflict(result) || result.ok) {
      const recovery = await dispatch(pullLatestCloudSnapshot({
        expectedUserId: ownerId, preserveLocalChanges: true, requiredSlices: ["meal"],
      }));
      scope.assertCurrent();
      throw new Error(pullLatestCloudSnapshot.fulfilled.match(recovery)
        ? MEAL_SYNC_CONFLICT_MESSAGE : MEAL_SYNC_RECOVERY_FAILED_MESSAGE);
    }
    throw new Error(getMealSyncErrorMessage(result));
  }

  const confirmedMeal = requireConfirmedMealState(result);
  hydrateCanonicalCompanion(dispatch, result.companion);
  scope.assertCurrent();
  dispatch(replaceMealState(confirmedMeal));
  return { ...result, meal: confirmedMeal };
};

const saveMealStateToCloud = async (dispatch: AppDispatch, baseMeal: MealState, nextMeal: MealState) => {
  const currentMeal = dispatch((_dispatch, getState) => getState().meal);
  const cachedMeal = readCachedRemoteSnapshot()?.meal;
  if (baseMeal !== currentMeal || (cachedMeal &&
    JSON.stringify(normalizeMealState(cachedMeal)) !== JSON.stringify(normalizeMealState(baseMeal)))) {
    throw new Error(MEAL_SYNC_RECOVERY_FAILED_MESSAGE);
  }
  return (await runMealMutation(dispatch, (scope) => syncRemoteMealState(nextMeal, scope))).meal;
};

export const addMealEntriesToCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  entries: MealEntry[]
) => (await runMealMutation(dispatch, (scope) => createRemoteMealEntries(entries, scope))).meal;

export const addProductIntakeToCloud = (
  dispatch: AppDispatch,
  payload: ProductIntakePayload
) => runMealMutation(dispatch, (scope) => createRemoteProductIntake(payload, scope));

export const removeMealEntryFromCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  entryId: string
) => (await runMealMutation(dispatch, (scope) => deleteRemoteMealEntry(entryId, scope))).meal;

export const updateMealEntryInCloud = async (
  dispatch: AppDispatch,
  meal: MealState,
  update: {
    id: string;
    product: Product;
    quantity: number;
    mealType: MealEntry["mealType"];
  },
  expectedEntry?: MealEntry
) => {
  const currentEntry = meal.items.find((item) => item.id === update.id);
  const normalizedEntry = (entry: MealEntry) => normalizeMealState({ items: [entry] }).items[0];
  if (!currentEntry || (expectedEntry &&
    JSON.stringify(normalizedEntry(currentEntry)) !== JSON.stringify(normalizedEntry(expectedEntry)))) {
    throw new MealEntryChangedError(MEAL_SYNC_RECOVERY_FAILED_MESSAGE);
  }
  return saveMealStateToCloud(dispatch, meal, buildMealStateAfterUpdateEntry(meal, update));
};

export const saveMealTemplateToCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  template: MealState["templates"][number]
) => (await runMealMutation(dispatch, (scope) => createRemoteMealTemplate(template, scope))).meal;

export const deleteMealTemplateFromCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  templateId: string
) => (await runMealMutation(dispatch, (scope) => deleteRemoteMealTemplate(templateId, scope))).meal;

export const applyMealTemplateInCloud = async (
  dispatch: AppDispatch,
  meal: MealState,
  templateId: string,
  entries: MealEntry[]
) =>
  saveMealStateToCloud(
    dispatch,
    meal,
    buildMealStateAfterApplyTemplate(meal, templateId, entries)
  );

export const saveMealProductToCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  product: Product
) => (await runMealMutation(dispatch, (scope) => saveRemoteMealProduct("saved", product, scope))).meal;

export const removeSavedMealProductFromCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  productKey: string
) => (await runMealMutation(dispatch, (scope) => deleteRemoteMealProduct("saved", productKey, scope))).meal;

export const rememberRecentMealProductInCloud = async (
  dispatch: AppDispatch,
  _meal: MealState,
  product: Product
) => (await runMealMutation(dispatch, (scope) => saveRemoteMealProduct("recent", product, scope))).meal;
