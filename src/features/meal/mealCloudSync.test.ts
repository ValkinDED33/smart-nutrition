import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCachedRemoteState, setCachedRemoteStateOwner, writeCachedRemoteSnapshot, writeCachedRemoteMeta } from "@shared/lib/remoteStateCache";
import { configureStore } from "@reduxjs/toolkit";
import authReducer, { hydrateSyncOutbox, setCredentials } from "@features/auth/authSlice";
import profileReducer from "@features/profile/profileSlice";
import waterReducer from "@features/water/waterSlice";
import fridgeReducer from "@features/fridge/fridgeSlice";
import communityReducer from "@features/community/communitySlice";
import companionReducer from "@features/companion/model/store";
import mealReducer from "./mealSlice";
import { clearSyncOutbox, enqueueSyncOutbox } from "@shared/lib/syncOutbox";
import type { MealEntry } from "@domain/meal/types";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { createInitialMealState } from "./mealSlice";
import {
  addMealEntriesToCloud,
  applyMealTemplateInCloud,
  saveMealProductToCloud,
  saveMealTemplateToCloud,
  removeMealEntryFromCloud,
  deleteMealTemplateFromCloud,
  removeSavedMealProductFromCloud,
  rememberRecentMealProductInCloud,
  updateMealEntryInCloud,
  MealEntryChangedError,
  mutateMealEntryDraftInCloud,
  mutateMealIntakeDraftInCloud,
  addProductIntakeToCloud,
} from "./mealCloudSync";
import { replaceMealState } from "./mealSlice";

const authApiMock = vi.hoisted(() => ({
  mutateRemoteMealEntry: vi.fn(),
  mutateRemoteMealIntakeDraft: vi.fn(),
  createRemoteProductIntake: vi.fn(),
  createRemoteMealEntries: vi.fn(),
  createRemoteMealTemplate: vi.fn(),
  deleteRemoteMealEntry: vi.fn(),
  deleteRemoteMealProduct: vi.fn(),
  deleteRemoteMealTemplate: vi.fn(),
  saveRemoteMealProduct: vi.fn(),
  syncRemoteMealState: vi.fn(),
  pullRemoteAppSnapshot: vi.fn(),
}));

vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(), ...authApiMock }));
vi.mock("@shared/api/authRemote", async (original) => ({ ...await original<typeof import("@shared/api/authRemote")>(),
  mutateRemoteMealEntry: authApiMock.mutateRemoteMealEntry, mutateRemoteMealIntakeDraft: authApiMock.mutateRemoteMealIntakeDraft }));

const ENTRY_ID_ONE = "one";
const TEMPLATE_ID_ONE = "template-one";
const TEMPLATE_CREATED_AT = "2026-07-03T08:00:00.000Z";
const MISSING_CANONICAL_MEAL_ERROR = "Backend did not return canonical meal state.";
const MEAL_SYNC_FAILED_MESSAGE = "Cloud sync could not save the latest meal data.";
const REFRESH_DIARY_MESSAGE = "Refresh the diary before repeating";
const NEWER_ENTRY_ID = "newer-entry";
const RAW_MEAL_SYNC_ERROR = "Provider stack trace: meal write failed";
const OWNER = "meal-sync-owner";
const INTAKE_DRAFT_ID = "sync-product-draft";
const INTAKE_REQUEST_ID = "sync-intake-request";
const PENDING_LOCAL_CHANGE_MESSAGE = "Pending local change";
const NEWER_MEAL_VERSION = "2026-12-12T14:00:00Z";
const createStore = () => {
  const store = configureStore({ reducer: { auth: authReducer, profile: profileReducer, meal: mealReducer,
    water: waterReducer, fridge: fridgeReducer, community: communityReducer, companion: companionReducer } });
  store.dispatch(setCredentials({ user: { id: OWNER, name: "QA", email: "meal@example.test", role: "USER",
    age: 30, weight: 70, height: 175, gender: "male", activity: "moderate", goal: "maintain" },
    syncMode: "remote-cloud", syncOutbox: clearSyncOutbox() }));
  return store;
};

const createEntry = (id: string): MealEntry => ({
  id,
  product: {
    id: `product-${id}`,
    name: `Product ${id}`,
    unit: "g",
    source: "Manual",
    nutrients: {
      ...createEmptyNutrients(),
      calories: 100,
      protein: 10,
      carbs: 12,
      fat: 3,
    },
  },
  quantity: 100,
  mealType: "breakfast",
  eatenAt: "2026-06-30T08:00:00.000Z",
  origin: "manual",
});

const intakePayload = () => ({ source: "manual" as const, product: createEntry(ENTRY_ID_ONE).product, quantity: 100,
  mealType: "breakfast" as const, idempotencyKey: INTAKE_REQUEST_ID,
  draftCompletion: { draftId: INTAKE_DRAFT_ID, expectedRevision: TEMPLATE_CREATED_AT, baseVersion: TEMPLATE_CREATED_AT } });
const intakeCloudCommands = [
  { name: "save", run: (dispatch: ReturnType<typeof createStore>["dispatch"]) => mutateMealIntakeDraftInCloud(dispatch, "save", INTAKE_DRAFT_ID,
    { requestId: INTAKE_REQUEST_ID, expectedRevision: null, input: { product: createEntry(ENTRY_ID_ONE).product, quantityInput: "", mealType: "breakfast", origin: "manual" } }, TEMPLATE_CREATED_AT),
  mock: authApiMock.mutateRemoteMealIntakeDraft },
  { name: "discard", run: (dispatch: ReturnType<typeof createStore>["dispatch"]) => mutateMealIntakeDraftInCloud(dispatch, "discard", INTAKE_DRAFT_ID,
    { requestId: INTAKE_REQUEST_ID, expectedRevision: TEMPLATE_CREATED_AT }, TEMPLATE_CREATED_AT), mock: authApiMock.mutateRemoteMealIntakeDraft },
  { name: "complete", run: (dispatch: ReturnType<typeof createStore>["dispatch"]) => addProductIntakeToCloud(dispatch, intakePayload()), mock: authApiMock.createRemoteProductIntake },
];

describe("mealCloudSync", () => {
  beforeEach(() => {
    clearCachedRemoteState();
    setCachedRemoteStateOwner(OWNER);
    clearSyncOutbox();
    vi.resetAllMocks();
  });
  afterEach(() => { setCachedRemoteStateOwner(null); clearSyncOutbox(); });

  it.each(intakeCloudCommands)("keeps unrelated pending outbox work after confirmed product draft $name", async ({ run, mock }) => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Unrelated pending profile change")));
    const outbox = store.getState().auth.syncOutbox;
    const meal = { ...createInitialMealState(), items: [createEntry(ENTRY_ID_ONE)] };
    mock.mockResolvedValueOnce({ ok: true, meal, meta: { updatedAt: TEMPLATE_CREATED_AT, mealUpdatedAt: TEMPLATE_CREATED_AT } });
    expect(await run(store.dispatch)).toMatchObject({ ok: true, meal });
    expect(store.getState().meal.items).toEqual(meal.items);
    expect(store.getState().auth.syncOutbox).toEqual(outbox);
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(1);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it("passes the exact product draft command, frozen version and owner scope to transport", async () => {
    const store = createStore();
    const body = { requestId: INTAKE_REQUEST_ID, expectedRevision: null, input: { product: createEntry(ENTRY_ID_ONE).product,
      quantityInput: "", mealType: "breakfast" as const, origin: "manual" as const } };
    authApiMock.mutateRemoteMealIntakeDraft.mockResolvedValueOnce({ ok: true, meal: createInitialMealState(), meta: null });
    await mutateMealIntakeDraftInCloud(store.dispatch, "save", INTAKE_DRAFT_ID, body, TEMPLATE_CREATED_AT);
    expect(authApiMock.mutateRemoteMealIntakeDraft).toHaveBeenCalledWith("save", INTAKE_DRAFT_ID, body, TEMPLATE_CREATED_AT,
      expect.objectContaining({ expectedUserId: OWNER }));
  });

  it("keeps completion payload identity and frozen draft context through cloud transport", async () => {
    const store = createStore(); const payload = intakePayload();
    authApiMock.createRemoteProductIntake.mockResolvedValueOnce({ ok: false, code: "REMOTE_UNAVAILABLE" });
    await expect(addProductIntakeToCloud(store.dispatch, payload)).rejects.toThrow(MEAL_SYNC_FAILED_MESSAGE);
    authApiMock.createRemoteProductIntake.mockResolvedValueOnce({ ok: true, meal: createInitialMealState(), meta: null });
    await addProductIntakeToCloud(store.dispatch, payload);
    expect(authApiMock.createRemoteProductIntake).toHaveBeenCalledTimes(2);
    for (const [command, scope] of authApiMock.createRemoteProductIntake.mock.calls) {
      expect(command).toBe(payload);
      expect(command.draftCompletion).toEqual(payload.draftCompletion);
      expect(scope.expectedUserId).toBe(OWNER);
    }
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(["save", "discard"] as const)("reports product draft %s conflict as MealEntryChangedError without replacing pending work", async (operation) => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox(PENDING_LOCAL_CHANGE_MESSAGE)));
    const previous = store.getState().meal, outbox = store.getState().auth.syncOutbox;
    authApiMock.mutateRemoteMealIntakeDraft.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    await expect(mutateMealIntakeDraftInCloud(store.dispatch, operation, INTAKE_DRAFT_ID,
      { requestId: INTAKE_REQUEST_ID, expectedRevision: TEMPLATE_CREATED_AT }, TEMPLATE_CREATED_AT)).rejects.toBeInstanceOf(MealEntryChangedError);
    expect(store.getState().meal).toBe(previous);
    expect(store.getState().auth.syncOutbox).toEqual(outbox);
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it("recovers a product draft conflict by reading canonical state, never by snapshot replacement", async () => {
    const store = createStore();
    const canonical = { ...createInitialMealState(), items: [createEntry(NEWER_ENTRY_ID)] };
    authApiMock.mutateRemoteMealIntakeDraft.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({ profile: null, meal: canonical, water: null, fridge: null, community: null,
      updatedAt: TEMPLATE_CREATED_AT, mealUpdatedAt: TEMPLATE_CREATED_AT });
    await expect(mutateMealIntakeDraftInCloud(store.dispatch, "discard", INTAKE_DRAFT_ID,
      { requestId: INTAKE_REQUEST_ID, expectedRevision: TEMPLATE_CREATED_AT }, TEMPLATE_CREATED_AT)).rejects.toBeInstanceOf(MealEntryChangedError);
    expect(store.getState().meal.items).toEqual(canonical.items);
    expect(authApiMock.pullRemoteAppSnapshot).toHaveBeenCalledOnce();
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(intakeCloudCommands)("leaves product draft $name and unrelated work untouched when confirmation is unavailable", async ({ run, mock }) => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox(PENDING_LOCAL_CHANGE_MESSAGE)));
    const previous = store.getState().meal, outbox = store.getState().auth.syncOutbox;
    mock.mockResolvedValueOnce({ ok: false, code: "STATE_SYNC_UNAVAILABLE", status: 501 });
    await expect(run(store.dispatch)).rejects.toThrow();
    expect(store.getState().meal).toBe(previous);
    expect(store.getState().auth.syncOutbox).toEqual(outbox);
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(intakeCloudCommands)("refuses unowned product draft $name before transport", async ({ run, mock }) => {
    setCachedRemoteStateOwner(null);
    const dispatch = vi.fn();
    await expect(run(dispatch as never)).rejects.toThrow(MEAL_SYNC_FAILED_MESSAGE);
    expect(mock).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each(intakeCloudCommands)("rechecks the version before applying product draft $name to Redux", async ({ run, mock }) => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Protect newer local state")));
    const canonical = { ...store.getState().meal, items: [createEntry(NEWER_ENTRY_ID)] };
    mock.mockImplementationOnce(async () => {
      store.dispatch(replaceMealState(canonical));
      writeCachedRemoteMeta({ updatedAt: NEWER_MEAL_VERSION, mealUpdatedAt: NEWER_MEAL_VERSION });
      return { ok: true, meal: createInitialMealState(), meta: { updatedAt: TEMPLATE_CREATED_AT, mealUpdatedAt: TEMPLATE_CREATED_AT } };
    });
    await expect(run(store.dispatch)).rejects.toThrow();
    expect(store.getState().meal.items).toEqual(canonical.items);
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(1);
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(intakeCloudCommands.flatMap((command) => ["success", "conflict", "failure"].map((outcome) => ({ ...command, outcome }))))(
    "does not apply late product draft $name ($outcome) to a replacement account", async ({ run, mock, outcome }) => {
      const dispatch = vi.fn(); let finish!: (value: unknown) => void;
      mock.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
      const pending = run(dispatch as never);
      setCachedRemoteStateOwner("meal-other-owner");
      finish(outcome === "success" ? { ok: true, meal: createInitialMealState() }
        : { ok: false, code: outcome === "conflict" ? "STATE_CONFLICT" : "REMOTE_UNAVAILABLE" });
      await expect(pending).rejects.toThrow();
      expect(dispatch).not.toHaveBeenCalled();
      expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
      expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
    }
  );

  it.each(["save", "discard", "apply"] as const)("keeps unrelated pending outbox work after a confirmed draft %s", async (operation) => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Unrelated pending profile change")));
    const outbox = store.getState().auth.syncOutbox;
    const meal = { ...createInitialMealState(), items: [createEntry(ENTRY_ID_ONE)] };
    authApiMock.mutateRemoteMealEntry.mockResolvedValueOnce({ ok: true, meal, meta: { updatedAt: TEMPLATE_CREATED_AT, mealUpdatedAt: TEMPLATE_CREATED_AT } });
    await mutateMealEntryDraftInCloud(store.dispatch, operation, ENTRY_ID_ONE, { requestId: "draft", expectedRevision: null }, TEMPLATE_CREATED_AT);
    expect(store.getState().auth.syncOutbox).toEqual(outbox);
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(1);
    expect(store.getState().meal.items).toEqual(meal.items);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it("rejects quick meal entry success without canonical backend meal state", async () => {
    const dispatch = vi.fn();
    authApiMock.createRemoteMealEntries.mockResolvedValueOnce({
      ok: true,
      meta: null,
    });

    await expect(
      addMealEntriesToCloud(
        dispatch as never,
        createInitialMealState(),
        [createEntry(ENTRY_ID_ONE)]
      )
    ).rejects.toThrow(MISSING_CANONICAL_MEAL_ERROR);

    expect(authApiMock.createRemoteMealEntries).toHaveBeenCalledWith([
      createEntry(ENTRY_ID_ONE),
    ], expect.objectContaining({ expectedUserId: OWNER }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("uses canonical backend meal state when quick add returns it", async () => {
    const dispatch = vi.fn();
    const entry = createEntry(ENTRY_ID_ONE);
    const canonicalEntry = createEntry("server-normalized");
    const canonicalMeal = {
      ...createInitialMealState(),
      items: [canonicalEntry],
    };
    authApiMock.createRemoteMealEntries.mockResolvedValueOnce({
      ok: true,
      meta: null,
      meal: canonicalMeal,
    });

    const next = await addMealEntriesToCloud(
      dispatch as never,
      createInitialMealState(),
      [entry]
    );

    expect(next).toBe(canonicalMeal);
    expect(next.items).toEqual([canonicalEntry]);
    expect(dispatch).toHaveBeenCalledWith(replaceMealState(canonicalMeal));
  });

  it("does not mutate the runtime meal state when quick add save fails", async () => {
    const dispatch = vi.fn();
    authApiMock.createRemoteMealEntries.mockResolvedValueOnce({
      ok: false,
      code: "REMOTE_UNAVAILABLE",
      message: RAW_MEAL_SYNC_ERROR,
      meta: null,
    });

    await expect(
      addMealEntriesToCloud(
        dispatch as never,
        createInitialMealState(),
        [createEntry(ENTRY_ID_ONE)]
      )
    ).rejects.toThrow(MEAL_SYNC_FAILED_MESSAGE);

    expect(dispatch).not.toHaveBeenCalled();
  });

  it("rejects meal template success without canonical backend meal state", async () => {
    const dispatch = vi.fn();
    const template = {
      id: TEMPLATE_ID_ONE,
      name: "Lunch",
      mealType: "lunch" as const,
      items: [{ product: createEntry(ENTRY_ID_ONE).product, quantity: 120 }],
      createdAt: TEMPLATE_CREATED_AT,
    };
    authApiMock.createRemoteMealTemplate.mockResolvedValueOnce({
      ok: true,
      meta: null,
    });

    await expect(
      saveMealTemplateToCloud(
        dispatch as never,
        createInitialMealState(),
        template
      )
    ).rejects.toThrow(MISSING_CANONICAL_MEAL_ERROR);

    expect(authApiMock.createRemoteMealTemplate).toHaveBeenCalledWith(template, expect.objectContaining({ expectedUserId: OWNER }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("uses canonical backend meal state when template save returns it", async () => {
    const dispatch = vi.fn();
    const template = {
      id: TEMPLATE_ID_ONE,
      name: "Lunch",
      mealType: "lunch" as const,
      items: [{ product: createEntry(ENTRY_ID_ONE).product, quantity: 120 }],
      createdAt: TEMPLATE_CREATED_AT,
    };
    const canonicalMeal = {
      ...createInitialMealState(),
      templates: [{ ...template, name: "Server Lunch" }],
    };
    authApiMock.createRemoteMealTemplate.mockResolvedValueOnce({
      ok: true,
      meta: null,
      meal: canonicalMeal,
    });

    const next = await saveMealTemplateToCloud(
      dispatch as never,
      createInitialMealState(),
      template
    );

    expect(next).toBe(canonicalMeal);
    expect(next.templates).toEqual([
      expect.objectContaining({ name: "Server Lunch" }),
    ]);
    expect(dispatch).toHaveBeenCalledWith(replaceMealState(canonicalMeal));
  });

  it("rejects saved product success without canonical backend meal state", async () => {
    const dispatch = vi.fn();
    const product = createEntry(ENTRY_ID_ONE).product;
    authApiMock.saveRemoteMealProduct.mockResolvedValueOnce({
      ok: true,
      meta: null,
    });

    await expect(
      saveMealProductToCloud(dispatch as never, createInitialMealState(), product)
    ).rejects.toThrow(MISSING_CANONICAL_MEAL_ERROR);

    expect(authApiMock.saveRemoteMealProduct).toHaveBeenCalledWith("saved", product, expect.objectContaining({ expectedUserId: OWNER }));
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("uses the same cloud-confirmed path when applying templates", async () => {
    const store = createStore();
    const entry = createEntry("one");
    const meal = {
      ...createInitialMealState(),
      templates: [
        {
          id: TEMPLATE_ID_ONE,
          name: "Breakfast",
          mealType: "breakfast" as const,
          items: [{ product: entry.product, quantity: entry.quantity }],
          createdAt: TEMPLATE_CREATED_AT,
        },
      ],
    };
    const canonicalMeal = { ...meal, items: [createEntry("confirmed-template-entry")] };
    store.dispatch(replaceMealState(meal));
    authApiMock.syncRemoteMealState.mockResolvedValueOnce({
      ok: true,
      meta: null,
      meal: canonicalMeal,
    });

    const next = await applyMealTemplateInCloud(
      store.dispatch,
      store.getState().meal,
      TEMPLATE_ID_ONE,
      [entry]
    );

    expect(next.items).toHaveLength(1);
    expect(authApiMock.syncRemoteMealState).toHaveBeenCalledWith(expect.objectContaining({ items: expect.arrayContaining([expect.objectContaining({ id: entry.id })]) }), expect.objectContaining({ expectedUserId: OWNER }));
    expect(next).toBe(canonicalMeal);
    expect(store.getState().meal.items).toEqual(next.items);
  });

  it("pulls the latest cloud snapshot instead of applying stale meal entries on conflict", async () => {
    const store = createStore();
    const cloudMeal = { ...createInitialMealState(), items: [createEntry("fresh-server-entry")] };
    authApiMock.createRemoteMealEntries.mockResolvedValueOnce({
      ok: false,
      code: "STATE_CONFLICT",
      message: "conflict",
      meta: null,
    });
    authApiMock.pullRemoteAppSnapshot.mockResolvedValueOnce({
      profile: null,
      meal: cloudMeal,
      water: null,
      fridge: null,
      community: null,
      companion: null,
      updatedAt: "2026-06-30T13:00:00.000Z",
      profileUpdatedAt: null,
      mealUpdatedAt: "2026-06-30T13:00:00.000Z",
      waterUpdatedAt: null,
    });

    await expect(
      addMealEntriesToCloud(
        store.dispatch,
        createInitialMealState(),
        [createEntry(ENTRY_ID_ONE)]
      )
    ).rejects.toThrow("latest cloud version has been loaded");

    expect(authApiMock.pullRemoteAppSnapshot).toHaveBeenCalledWith(expect.objectContaining({ force: true, cacheResult: false,
      scope: expect.objectContaining({ expectedUserId: OWNER }) }));
    expect(store.getState().meal.items).toEqual(cloudMeal.items);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it("keeps unsynced changes on conflict and never claims the latest diary was loaded", async () => {
    const store = createStore();
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox(PENDING_LOCAL_CHANGE_MESSAGE)));
    const previous = store.getState().meal;
    authApiMock.createRemoteMealEntries.mockResolvedValueOnce({ ok: false, code: "STATE_CONFLICT" });
    await expect(addMealEntriesToCloud(store.dispatch, previous, [createEntry(ENTRY_ID_ONE)]))
      .rejects.toThrow(REFRESH_DIARY_MESSAGE);
    expect(store.getState().meal).toBe(previous);
    expect(store.getState().auth.syncOutbox.pendingChanges).toBe(1);
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it.each(["deleteEntry", "saveTemplate", "deleteTemplate", "saveProduct", "removeProduct", "recentProduct"].flatMap(
    (operation) => ["success", "failure"].map((outcome) => ({ operation, outcome }))
  ))(
    "applies only canonical results for $operation ($outcome) without a whole-diary fallback", async ({ operation, outcome }) => {
      const dispatch = vi.fn();
      const meal = createInitialMealState();
      const product = createEntry(ENTRY_ID_ONE).product;
      const refusal = { ok: false, code: "REMOTE_UNAVAILABLE", meta: null };
      const canonical = { ...meal, items: [createEntry("canonical-command-entry")] };
      for (const mock of [authApiMock.deleteRemoteMealEntry, authApiMock.createRemoteMealTemplate, authApiMock.deleteRemoteMealTemplate,
        authApiMock.saveRemoteMealProduct, authApiMock.deleteRemoteMealProduct]) mock.mockResolvedValueOnce(
          outcome === "success" ? { ok: true, meal: canonical, meta: null } : refusal
        );
      const actions = new Map([
        ["deleteEntry", () => removeMealEntryFromCloud(dispatch as never, meal, ENTRY_ID_ONE)],
        ["saveTemplate", () => saveMealTemplateToCloud(dispatch as never, meal, { id: TEMPLATE_ID_ONE, name: "Breakfast", mealType: "breakfast", items: [], createdAt: TEMPLATE_CREATED_AT })],
        ["deleteTemplate", () => deleteMealTemplateFromCloud(dispatch as never, meal, TEMPLATE_ID_ONE)],
        ["saveProduct", () => saveMealProductToCloud(dispatch as never, meal, product)],
        ["removeProduct", () => removeSavedMealProductFromCloud(dispatch as never, meal, "saved-product")],
        ["recentProduct", () => rememberRecentMealProductInCloud(dispatch as never, meal, product)],
      ]);
      if (outcome === "success") {
        expect(await actions.get(operation)!()).toBe(canonical);
        expect(dispatch).toHaveBeenCalledWith(replaceMealState(canonical));
      } else {
        await expect(actions.get(operation)!()).rejects.toThrow(MEAL_SYNC_FAILED_MESSAGE);
        expect(dispatch).not.toHaveBeenCalled();
      }
      expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
    }
  );

  it("rejects whole-diary success without canonical data instead of accepting its local candidate", async () => {
    const store = createStore();
    const previous = store.getState().meal;
    authApiMock.syncRemoteMealState.mockResolvedValueOnce({ ok: true, meta: null });
    await expect(applyMealTemplateInCloud(store.dispatch, previous, TEMPLATE_ID_ONE, [createEntry(ENTRY_ID_ONE)]))
      .rejects.toThrow(MISSING_CANONICAL_MEAL_ERROR);
    expect(store.getState().meal).toBe(previous);
  });

  it.each(["edit", "template"])("does not submit a stale whole-diary %s candidate", async (kind) => {
    const store = createStore();
    const previous = store.getState().meal;
    store.dispatch(replaceMealState({ ...previous, items: [createEntry(NEWER_ENTRY_ID)] }));
    const pending = kind === "edit"
      ? updateMealEntryInCloud(store.dispatch, previous, { ...createEntry(ENTRY_ID_ONE), id: ENTRY_ID_ONE })
      : applyMealTemplateInCloud(store.dispatch, previous, TEMPLATE_ID_ONE, [createEntry(ENTRY_ID_ONE)]);
    await expect(pending).rejects.toThrow(REFRESH_DIARY_MESSAGE);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
    expect(store.getState().meal.items[0]?.id).toBe(NEWER_ENTRY_ID);
  });

  it.each(["quantity", "product", "mealType", "deleted"])("rejects edits after the original entry's %s changed", async (change) => {
    const store = createStore();
    const entry = createEntry(ENTRY_ID_ONE);
    const altered = change === "quantity" ? { ...entry, quantity: 250 }
      : change === "product" ? { ...entry, product: { ...entry.product, name: "Changed product" } }
      : { ...entry, mealType: "dinner" as const };
    store.dispatch(replaceMealState({ items: change === "deleted" ? [] : [altered] }));
    const current = store.getState().meal;
    await expect(updateMealEntryInCloud(store.dispatch, current, { ...entry, quantity: 175 }, entry))
      .rejects.toBeInstanceOf(MealEntryChangedError);
    expect(store.getState().meal).toBe(current);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
  });

  it("keeps unrelated newly confirmed records when saving an unchanged original entry", async () => {
    const store = createStore();
    store.dispatch(replaceMealState({ items: [createEntry(ENTRY_ID_ONE)] }));
    const original = store.getState().meal.items[0]!;
    store.dispatch(replaceMealState({ items: [original, createEntry(NEWER_ENTRY_ID)] }));
    const current = store.getState().meal;
    authApiMock.syncRemoteMealState.mockResolvedValueOnce({ ok: true,
      meal: { ...current, items: [{ ...original, quantity: 175 }, current.items[1]] } });
    await updateMealEntryInCloud(store.dispatch, current, { ...original, quantity: 175 }, original);
    expect(authApiMock.syncRemoteMealState).toHaveBeenCalledWith(expect.objectContaining({
      items: expect.arrayContaining([expect.objectContaining({ id: NEWER_ENTRY_ID }), expect.objectContaining({ id: ENTRY_ID_ONE, quantity: 175 })]),
    }), expect.objectContaining({ expectedUserId: OWNER }));
  });

  it("rejects a stale base even when a newer HTTP receipt has not reached Redux yet", async () => {
    const store = createStore();
    const previous = store.getState().meal;
    writeCachedRemoteSnapshot({ profile: null, water: null, fridge: null, community: null,
      meal: { ...previous, items: [createEntry("newer-cached-entry")] } });
    await expect(applyMealTemplateInCloud(store.dispatch, previous, TEMPLATE_ID_ONE, [createEntry(ENTRY_ID_ONE)]))
      .rejects.toThrow(REFRESH_DIARY_MESSAGE);
    expect(authApiMock.syncRemoteMealState).not.toHaveBeenCalled();
    expect(store.getState().meal).toBe(previous);
  });

  it("rechecks a receipt before Redux and never replaces a newer accepted meal", async () => {
    const store = createStore();
    const newerMeal = { ...store.getState().meal, items: [createEntry(NEWER_ENTRY_ID)] };
    authApiMock.createRemoteMealEntries.mockImplementationOnce(async () => {
      store.dispatch(replaceMealState(newerMeal));
      writeCachedRemoteMeta({ updatedAt: NEWER_MEAL_VERSION, mealUpdatedAt: NEWER_MEAL_VERSION });
      return { ok: true, meal: createInitialMealState(), meta: { updatedAt: "2026-12-12T13:00:00Z", mealUpdatedAt: "2026-12-12T13:00:00Z" } };
    });
    store.dispatch(hydrateSyncOutbox(enqueueSyncOutbox("Protect newer local state")));
    await expect(addMealEntriesToCloud(store.dispatch, store.getState().meal, [createEntry(ENTRY_ID_ONE)]))
      .rejects.toThrow(REFRESH_DIARY_MESSAGE);
    expect(store.getState().meal.items).toEqual(newerMeal.items);
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
  });

  it("refuses an unowned meal command before transport or local mutation", async () => {
    setCachedRemoteStateOwner(null);
    const dispatch = vi.fn();
    await expect(addMealEntriesToCloud(dispatch as never, createInitialMealState(), [createEntry(ENTRY_ID_ONE)]))
      .rejects.toThrow(MEAL_SYNC_FAILED_MESSAGE);
    expect(authApiMock.createRemoteMealEntries).not.toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it.each(["success", "conflict", "failure"])("does not apply an old account's late %s or start recovery", async (outcome) => {
    const dispatch = vi.fn();
    let finish!: (value: unknown) => void;
    authApiMock.createRemoteMealEntries.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const saving = addMealEntriesToCloud(dispatch as never, createInitialMealState(), [createEntry(ENTRY_ID_ONE)]);
    setCachedRemoteStateOwner("meal-other-owner");
    finish(outcome === "success" ? { ok: true, meal: createInitialMealState() } : { ok: false, code: outcome === "conflict" ? "STATE_CONFLICT" : "REMOTE_UNAVAILABLE" });
    await expect(saving).rejects.toThrow();
    expect(dispatch).not.toHaveBeenCalled();
    expect(authApiMock.pullRemoteAppSnapshot).not.toHaveBeenCalled();
  });
});
