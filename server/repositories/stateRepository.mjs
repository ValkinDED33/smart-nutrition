import { projectCompanionAppearance, publicCompanionState } from "../services/companionProgressPolicy.mjs";
import { StateApiError } from "../lib/domain.mjs";

export const createStateRepository = (storage) => {
  const progress = storage.companionProgress;
  const runProgress = async (operation) => {
    try { return await operation(); } catch (error) {
      if (error instanceof StateApiError) throw error;
      throw new StateApiError("COMPANION_PROGRESS_UNAVAILABLE", "Companion progress is temporarily unavailable.");
    }
  };
  const reconcileAfterSave = async (userId) => {
    if (!progress) return;
    try { await progress.reconcile(userId); } catch (error) {
      console.warn("[companion] pending reconciliation", { code: String(error?.code ?? error?.name ?? "UNAVAILABLE").slice(0, 64) });
    }
  };
  const save = async (userId, operation) => {
    if (progress) await runProgress(() => progress.initialize(userId));
    const result = await operation();
    if (result != null) await reconcileAfterSave(userId);
    return result;
  };
  const prepareProfile = async (userId, profile) => {
    if (!progress) return profile;
    const record = await runProgress(() => progress.initialize(userId));
    return projectCompanionAppearance(profile, record);
  };
  const repository = {
  getSnapshotByUserId: async (userId, user) => {
    if (progress) {
      await runProgress(() => progress.initialize(userId));
      await reconcileAfterSave(userId);
    }
    return storage.getSnapshotByUserId(userId, user);
  },
  getSnapshotMetaByUserId: (userId) => storage.getSnapshotMetaByUserId(userId),
  upsertSnapshot: async (userId, snapshot, syncContext) => {
    const profile = await prepareProfile(userId, snapshot?.profile);
    const record = progress ? await progress.find(userId) : null;
    return save(userId, () => storage.upsertSnapshot(userId, { ...snapshot, profile, ...(record ? { companion: record.state } : {}) }, syncContext));
  },
  getProfileStateByUserId: (userId, user) => storage.getProfileStateByUserId(userId, user),
  upsertProfileState: async (userId, profileState, syncContext) =>
    save(userId, async () => storage.upsertProfileState(userId, await prepareProfile(userId, profileState), syncContext)),
  getMealStateByUserId: (userId) => storage.getMealStateByUserId(userId),
  upsertMealState: (userId, mealState, syncContext) =>
    save(userId, () => storage.upsertMealState(userId, mealState, syncContext)),
  getWaterStateByUserId: (userId) => storage.getWaterStateByUserId(userId),
  upsertWaterState: (userId, waterState, syncContext) =>
    save(userId, () => storage.upsertWaterState(userId, waterState, syncContext)),
  getFridgeStateByUserId: (userId) => storage.getFridgeStateByUserId(userId),
  upsertFridgeState: (userId, fridgeState, syncContext) =>
    storage.upsertFridgeState(userId, fridgeState, syncContext),
  getCommunityStateByUserId: (userId) => storage.getCommunityStateByUserId(userId),
  upsertCommunityState: (userId, communityState, syncContext) =>
    storage.upsertCommunityState(userId, communityState, syncContext),
  getCompanionStateByUserId: async (userId) => progress
    ? publicCompanionState(await runProgress(() => progress.reconcile(userId)), userId)
    : storage.getCompanionStateByUserId(userId),
  upsertCompanionState: (userId, companionState, syncContext) =>
    storage.upsertCompanionState(userId, companionState, syncContext),
  addMealEntries: (userId, entries, syncContext) =>
    save(userId, () => storage.addMealEntries(userId, entries, syncContext)),
  removeMealEntry: (userId, entryId, syncContext) =>
    storage.removeMealEntry(userId, entryId, syncContext),
  addMealTemplate: (userId, template, syncContext) =>
    storage.addMealTemplate(userId, template, syncContext),
  deleteMealTemplate: (userId, templateId, syncContext) =>
    storage.deleteMealTemplate(userId, templateId, syncContext),
  upsertMealProduct: (userId, bucketType, product, syncContext) =>
    storage.upsertMealProduct(userId, bucketType, product, syncContext),
  removeMealProduct: (userId, bucketType, productKey, syncContext) =>
    storage.removeMealProduct(userId, bucketType, productKey, syncContext),
  };

  if (typeof storage.getMealStateReceiptByUserId === "function") {
    repository.getMealStateReceiptByUserId = (userId) => storage.getMealStateReceiptByUserId(userId);
  }

  if (typeof storage.mutateMealEntry === "function") {
    repository.mutateMealEntry = async (userId, command, syncContext) => {
      const result = await storage.mutateMealEntry(userId, command, syncContext);
      if (result != null && command.operation === "apply") await reconcileAfterSave(userId);
      return result;
    };
  }

  if (typeof storage.mutateMealIntakeDraft === "function") {
    repository.mutateMealIntakeDraft = async (userId, command, syncContext) => {
      const result = await storage.mutateMealIntakeDraft(userId, command, syncContext);
      if (result != null && command.operation === "apply") await reconcileAfterSave(userId);
      return result;
    };
  }

  if (typeof storage.upsertUserProfileAndState === "function") {
    repository.upsertUserProfileAndState = async (userId, profileState, user, syncContext) =>
    save(userId, async () => storage.upsertUserProfileAndState(userId, await prepareProfile(userId, profileState), user, syncContext));
  }

  if (progress) {
    repository.reconcileCompanionProgress = (userId) => runProgress(() => progress.reconcile(userId));
    repository.selectCompanionItem = (userId, itemId) => runProgress(() => progress.select(userId, itemId));
    repository.exportCompanionProgress = (userId) => progress.exportForUser(userId);
  }

  return repository;
};
