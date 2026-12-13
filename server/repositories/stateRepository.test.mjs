import { describe, expect, it, vi } from "vitest";
import { createStateRepository } from "./stateRepository.mjs";

const createStorage = (overrides = {}) => ({
  getSnapshotByUserId: vi.fn(),
  getSnapshotMetaByUserId: vi.fn(),
  upsertSnapshot: vi.fn(),
  getProfileStateByUserId: vi.fn(),
  upsertProfileState: vi.fn(),
  getMealStateByUserId: vi.fn(),
  upsertMealState: vi.fn(),
  getWaterStateByUserId: vi.fn(),
  upsertWaterState: vi.fn(),
  getFridgeStateByUserId: vi.fn(),
  upsertFridgeState: vi.fn(),
  getCommunityStateByUserId: vi.fn(),
  upsertCommunityState: vi.fn(),
  getCompanionStateByUserId: vi.fn(),
  upsertCompanionState: vi.fn(),
  addMealEntries: vi.fn(),
  removeMealEntry: vi.fn(),
  addMealTemplate: vi.fn(),
  deleteMealTemplate: vi.fn(),
  upsertMealProduct: vi.fn(),
  removeMealProduct: vi.fn(),
  ...overrides,
});

describe("stateRepository", () => {
  it("only advertises atomic intake drafts on capable adapters and rewards confirmed apply only", async () => {
    expect(createStateRepository(createStorage())).not.toHaveProperty("mutateMealIntakeDraft");
    const storage = createStorage({ mutateMealIntakeDraft: vi.fn(async () => ({ items: [] })),
      companionProgress: { initialize: vi.fn(), reconcile: vi.fn() } });
    const repository = createStateRepository(storage), sync = { baseVersion: "v1" };
    for (const operation of ["save", "discard"]) await repository.mutateMealIntakeDraft("A", { kind: "intake", operation }, sync);
    expect(storage.companionProgress.initialize).not.toHaveBeenCalled();
    expect(storage.companionProgress.reconcile).not.toHaveBeenCalled();
    await repository.mutateMealIntakeDraft("A", { kind: "intake", operation: "apply" }, sync);
    expect(storage.mutateMealIntakeDraft).toHaveBeenLastCalledWith("A", { kind: "intake", operation: "apply" }, sync);
    expect(storage.companionProgress.reconcile).toHaveBeenCalledOnce();
    storage.mutateMealIntakeDraft.mockResolvedValueOnce(null);
    await repository.mutateMealIntakeDraft("A", { kind: "intake", operation: "apply" }, sync);
    expect(storage.companionProgress.reconcile).toHaveBeenCalledOnce();
  });
  it("only advertises draft commands on capable adapters, without food rewards for save/discard", async () => {
    expect(createStateRepository(createStorage())).not.toHaveProperty("mutateMealEntry");
    const storage = createStorage({ mutateMealEntry: vi.fn(async () => ({ items: [] })),
      companionProgress: { initialize: vi.fn(), reconcile: vi.fn() } });
    const repository = createStateRepository(storage);
    for (const operation of ["save", "discard"]) await repository.mutateMealEntry("A", { operation }, { baseVersion: "v1" });
    expect(storage.companionProgress.initialize).not.toHaveBeenCalled();
    expect(storage.companionProgress.reconcile).not.toHaveBeenCalled();
    await repository.mutateMealEntry("A", { operation: "apply" }, { baseVersion: "v1" });
    expect(storage.companionProgress.reconcile).toHaveBeenCalledOnce();
    expect(storage.companionProgress.initialize).not.toHaveBeenCalled();
  });
  it("advertises consistent meal reads only when the adapter implements them", async () => {
    expect(createStateRepository(createStorage())).not.toHaveProperty("getMealStateReceiptByUserId");
    const receipt = { meal: { items: [] }, meta: { updatedAt: "v1" } };
    const storage = createStorage({ getMealStateReceiptByUserId: vi.fn(async () => receipt) });
    expect(await createStateRepository(storage).getMealStateReceiptByUserId("A")).toBe(receipt);
    expect(storage.getMealStateReceiptByUserId).toHaveBeenCalledWith("A");
    expect(storage.getMealStateByUserId).not.toHaveBeenCalled();
    expect(storage.getSnapshotMetaByUserId).not.toHaveBeenCalled();
  });

  it("exposes atomic profile/user persistence only when storage supports it", async () => {
    const atomicStorage = createStorage({
      upsertUserProfileAndState: vi.fn(async () => ({
        user: { id: "user-1" },
        profile: { dailyCalories: 2100 },
      })),
    });

    const repository = createStateRepository(atomicStorage);

    expect(typeof repository.upsertUserProfileAndState).toBe("function");
    await expect(
      repository.upsertUserProfileAndState(
        "user-1",
        { dailyCalories: 2100 },
        { id: "user-1" },
        { baseVersion: "v1" }
      )
    ).resolves.toMatchObject({
      user: { id: "user-1" },
      profile: { dailyCalories: 2100 },
    });
    expect(atomicStorage.upsertUserProfileAndState).toHaveBeenCalledWith(
      "user-1",
      { dailyCalories: 2100 },
      { id: "user-1" },
      { baseVersion: "v1" }
    );
  });

  it("does not fake atomic profile/user persistence when storage lacks it", () => {
    const repository = createStateRepository(createStorage());

    expect(repository).not.toHaveProperty("upsertUserProfileAndState");
  });
});
