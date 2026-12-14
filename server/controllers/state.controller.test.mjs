import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { createStateController } from "./state.controller.mjs";
import { createStateRoutes } from "../routes/state.routes.mjs";

class MemoryResponse {
  statusCode = 200;
  headers = {};
  body = "";

  setHeader(name, value) { this.headers[name] = value; }

  writeHead(statusCode, headers = {}) {
    this.statusCode = statusCode;
    this.headers = { ...this.headers, ...headers };
  }

  end(body = "") {
    this.body = String(body);
  }
}

const createJsonRequest = (body) => {
  const request = Readable.from([Buffer.from(JSON.stringify(body))]);
  request.headers = { "content-type": "application/json" };
  return request;
};

const createMealState = () => ({
  items: [
    {
      id: "entry-server-1",
      product: { id: "product-1", name: "Server oatmeal" },
      quantity: 120,
    },
  ],
  templates: [],
  savedProducts: [{ id: "saved-server-1", name: "Server yogurt" }],
  recentProducts: [],
  personalBarcodeProducts: [],
  totalNutrients: { calories: 180 },
});

const createCommunityState = () => ({
  friends: [{ id: "friend-server-1", name: "Server friend", status: "online" }],
  messages: [],
  roomMessages: [],
  posts: [],
  comments: [],
  reports: [],
  progressCards: [],
  favoritePostIds: [],
});

const createStateService = (mealState, communityState = createCommunityState()) => ({
  addMealEntries: vi.fn(async () => undefined),
  upsertMealProduct: vi.fn(async () => undefined),
  saveCommunityState: vi.fn(async () => communityState),
  getMealState: vi.fn(async () => mealState),
  getMealStateReceipt: vi.fn(async () => ({ meal: mealState, meta: {
    updatedAt: "2026-07-10T10:00:00.000Z",
    mealUpdatedAt: "2026-07-10T10:00:00.000Z",
    communityUpdatedAt: "2026-07-10T10:00:00.000Z",
  } })),
  getSnapshotMeta: vi.fn(async () => ({
    updatedAt: "2026-07-10T10:00:00.000Z",
    mealUpdatedAt: "2026-07-10T10:00:00.000Z",
    communityUpdatedAt: "2026-07-10T10:00:00.000Z",
  })),
});

const createController = (stateService) =>
  createStateController({
    stateService,
    platformService: {},
    photoAnalysisService: {},
    bodyLimitBytes: 1024,
    getSyncContext: () => ({ source: "test" }),
    broadcastStateMeta: vi.fn(async () => undefined),
  });

describe("catalog form request ownership", () => {
  it.each(["listOwnFoodSubmissions", "findFoodDuplicates"])("%s returns a no-store viewer-bound list", async (method) => {
    const platformService = { listOwnCatalogProducts: vi.fn(async () => []), findCatalogDuplicates: vi.fn(async () => []) };
    const controller = createStateController({ platformService }); const response = new MemoryResponse();
    await controller[method]({ response, auth: { user: { id: "A" } }, url: new URL("http://local/api/foods/submissions?expectedUserId=A") });
    expect(JSON.parse(response.body)).toEqual({ viewerUserId: "A", items: [] }); expect(response.headers["Cache-Control"]).toBe("no-store");
  });
  it.each(["listOwnFoodSubmissions", "findFoodDuplicates"])("%s refuses a changed owner before reading private data", async (method) => {
    const platformService = { listOwnCatalogProducts: vi.fn(), findCatalogDuplicates: vi.fn() };
    await expect(createStateController({ platformService })[method]({ response: new MemoryResponse(), auth: { user: { id: "B" } },
      url: new URL("http://local/api/foods/submissions?expectedUserId=A") })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(platformService.listOwnCatalogProducts).not.toHaveBeenCalled(); expect(platformService.findCatalogDuplicates).not.toHaveBeenCalled();
  });
  it("refuses missing/mismatched submission owners before consuming the body", async () => {
    const platformService = { submitCatalogProduct: vi.fn() }, read = vi.fn(() => { throw new Error("Body must not be read"); });
    const controller = createStateController({ platformService, bodyLimitBytes: 1024 });
    for (const suffix of ["", "?expectedUserId=B"]) await expect(controller.submitFoodSubmission({ request: { [Symbol.asyncIterator]: read },
      response: new MemoryResponse(), auth: { user: { id: "A" } }, url: new URL(`http://local/api/foods/submissions${suffix}`) }))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(read).not.toHaveBeenCalled(); expect(platformService.submitCatalogProduct).not.toHaveBeenCalled();
  });
  it.each([undefined, "B"])("refuses a mismatched body owner: %s", async (expectedUserId) => {
    const platformService = { submitCatalogProduct: vi.fn() };
    await expect(createStateController({ platformService, bodyLimitBytes: 1024 }).submitFoodSubmission({
      request: createJsonRequest({ name: "Catalog QA", expectedUserId }), response: new MemoryResponse(), auth: { user: { id: "A" } },
      url: new URL("http://local/api/foods/submissions?expectedUserId=A") })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(platformService.submitCatalogProduct).not.toHaveBeenCalled();
  });
  it("returns the confirmed receipt with the authenticated viewer", async () => {
    const saved = { item: { id: "confirmed-product", ownerUserId: "A" }, possibleDuplicates: [] };
    const platformService = { submitCatalogProduct: vi.fn(async () => saved) }, response = new MemoryResponse();
    const body = { name: "Catalog QA", expectedUserId: "A" };
    await createStateController({ platformService, bodyLimitBytes: 1024 }).submitFoodSubmission({ request: createJsonRequest(body), response,
      auth: { user: { id: "A" } }, url: new URL("http://local/api/foods/submissions?expectedUserId=A") });
    expect(response.statusCode).toBe(201); expect(JSON.parse(response.body)).toEqual({ ...saved, viewerUserId: "A" });
    expect(response.headers["Cache-Control"]).toBe("no-store"); expect(platformService.submitCatalogProduct).toHaveBeenCalledWith({ id: "A" }, body);
  });
});

describe("state controller meal mutation contracts", () => {
  it.each(["saveMealIntakeDraft", "discardMealIntakeDraft"])("%s returns a canonical no-store receipt without reward reconciliation", async (method) => {
    const stateService = createStateService(createMealState());
    stateService[method] = vi.fn(); stateService.getCompanionState = vi.fn();
    const response = new MemoryResponse(), body = { requestId: "intake-command" };
    await createController(stateService)[method]({ request: createJsonRequest(body), response, auth: { user: { id: "A" } },
      url: new URL("http://local/api/meal-intake-drafts/draft?expectedUserId=A"), params: { draftId: "draft" } });
    expect(stateService[method]).toHaveBeenCalledWith({ id: "A" }, "draft", body, { source: "test" });
    expect(JSON.parse(response.body)).toMatchObject({ ok: true, meal: createMealState() });
    expect(response.headers["Cache-Control"]).toBe("no-store");
    expect(stateService.getMealStateReceipt).toHaveBeenCalledOnce(); expect(stateService.getCompanionState).not.toHaveBeenCalled();
    expect(stateService.getMealState).not.toHaveBeenCalled(); expect(stateService.getSnapshotMeta).not.toHaveBeenCalled();
  });

  it.each(["missing", "present", "library-failed"])("confirms intake outcomes from the final consistent receipt: %s", async (kind) => {
    const mealState = createMealState(), canonicalEntry = mealState.items[0], product = mealState.savedProducts[0];
    const stateService = createStateService(mealState);
    stateService.addProductIntake = vi.fn(async () => ({ product, entry: { ...canonicalEntry, id: kind === "missing" ? "not-saved" : canonicalEntry.id, quantity: 999 },
      outcomes: { mealAdded: true, librarySaved: kind !== "library-failed" } }));
    const response = new MemoryResponse();
    await createController(stateService).addProductIntake({ request: createJsonRequest({}), response, auth: { user: { id: "A" } } });
    const payload = JSON.parse(response.body);
    expect(payload.outcomes.mealAdded).toBe(kind !== "missing");
    expect(payload.outcomes.librarySaved).toBe(kind !== "library-failed");
    if (kind !== "missing") expect(payload.entry).toEqual(canonicalEntry);
    expect(stateService.getMealStateReceipt).toHaveBeenCalledOnce();
  });
  it.each(["saveMealEntryDraft", "discardMealEntryDraft", "updateMealEntry"])("%s requires a matching owner before reading the body", async (method) => {
    const stateService = createStateService(createMealState());
    stateService[method] = vi.fn();
    const read = vi.fn(() => { throw new Error("Body must not be read"); });
    const request = { [Symbol.asyncIterator]: read };
    for (const expected of ["B", ""]) {
      await expect(createController(stateService)[method]({ request, response: new MemoryResponse(), auth: { user: { id: "A" } },
        url: new URL(`http://local/api/meal-entry-drafts/entry${expected ? `?expectedUserId=${expected}` : ""}`), params: { entryId: "entry" } })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(read).not.toHaveBeenCalled(); expect(stateService[method]).not.toHaveBeenCalled();
  });
  it.each(["saveMealEntryDraft", "discardMealEntryDraft", "updateMealEntry"])("%s uses one canonical receipt, with no draft-only reward reconciliation", async (method) => {
    const stateService = createStateService(createMealState());
    stateService[method] = vi.fn(); stateService.getCompanionState = vi.fn();
    const response = new MemoryResponse(); const request = { requestId: "draft-request" };
    await createController(stateService)[method]({ request: createJsonRequest(request), response, auth: { user: { id: "A" } },
      url: new URL("http://local/api/meal-entry-drafts/entry?expectedUserId=A"), params: { entryId: "entry" } });
    expect(stateService[method]).toHaveBeenCalledWith({ id: "A" }, "entry", request, { source: "test" });
    expect(JSON.parse(response.body)).toMatchObject({ ok: true, meal: createMealState() });
    expect(stateService.getMealStateReceipt).toHaveBeenCalledOnce();
    expect(stateService.getMealState).not.toHaveBeenCalled(); expect(stateService.getSnapshotMeta).not.toHaveBeenCalled();
    expect(stateService.getCompanionState).toHaveBeenCalledTimes(method === "updateMealEntry" ? 1 : 0);
  });
  it("registers the three extensions on the existing meal domain router", () => {
    const controller = createController(createStateService(createMealState()));
    const routes = createStateRoutes({ stateController: controller });
    for (const [method, pathname, handler] of [["PUT", "/api/meal-entry-drafts/entry", "saveMealEntryDraft"],
      ["DELETE", "/api/meal-entry-drafts/entry", "discardMealEntryDraft"], ["PATCH", "/api/meal-entries/entry", "updateMealEntry"]]) {
      expect(routes.find((route) => route.method === method && route.match?.(pathname))?.handler).toBe(controller[handler]);
    }
  });
  it.each(["saveMealState", "addMealEntries", "addProductIntake", "deleteMealEntry", "addMealTemplate", "deleteMealTemplate", "upsertMealProduct", "removeMealProduct"])(
    "returns one consistent receipt for %s without separate meal/meta reads", async (method) => {
      const stateService = createStateService(createMealState());
      stateService[method] = vi.fn(async () => ({ ok: true, meal: { items: [] }, catalog: { accepted: true } }));
      if (method === "deleteMealEntry") stateService.removeMealEntry = stateService[method];
      stateService.getMealState.mockRejectedValue(new Error("Separate reads are forbidden"));
      stateService.getSnapshotMeta.mockRejectedValue(new Error("Separate reads are forbidden"));
      const response = new MemoryResponse();
      await createController(stateService)[method]({ request: createJsonRequest({}), response,
        auth: { user: { id: "A" } }, params: { entryId: "entry", templateId: "template", bucket: "saved", productKey: "product" } });
      expect(JSON.parse(response.body)).toMatchObject({ ok: true, meal: createMealState(),
        meta: { updatedAt: "2026-07-10T10:00:00.000Z", mealUpdatedAt: "2026-07-10T10:00:00.000Z" } });
      if (method === "addProductIntake") expect(JSON.parse(response.body).catalog).toEqual({ accepted: true });
      expect(stateService.getMealStateReceipt).toHaveBeenCalledWith({ id: "A" });
      expect(stateService.getMealState).not.toHaveBeenCalled();
      expect(stateService.getSnapshotMeta).not.toHaveBeenCalled();
    }
  );

  it("does not send successful JSON when the committed diary cannot be confirmed", async () => {
    const stateService = createStateService(createMealState());
    stateService.getMealStateReceipt.mockRejectedValue(new Error("Receipt unavailable"));
    const response = new MemoryResponse();
    await expect(createController(stateService).addMealEntries({ request: createJsonRequest({}), response,
      auth: { user: { id: "A" } } })).rejects.toThrow("Receipt unavailable");
    expect(response.body).toBe("");
  });

  it.each(["getSnapshot", "analyzePhoto", "saveMealState", "saveWaterState", "saveFridgeState", "addMealEntries", "addProductIntake", "deleteMealEntry", "addMealTemplate", "deleteMealTemplate", "upsertMealProduct", "removeMealProduct"])(
    "rejects %s before reading or writing when the cookie-session owner changed", async (method) => {
      const stateService = { [method]: vi.fn() };
      const request = createJsonRequest({});
      await expect(createController(stateService)[method]({
        auth: { user: { id: "B" } }, url: new URL("https://example.test/api/meal-state?expectedUserId=A"),
        request, response: new MemoryResponse(), params: {},
      })).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(stateService[method]).not.toHaveBeenCalled();
      expect(request.readableDidRead).toBe(false);
    }
  );

  it("returns canonical meal state for a successful whole-diary save instead of just metadata", async () => {
    const mealState = createMealState();
    const stateService = { ...createStateService(mealState), saveMealState: vi.fn() };
    const response = new MemoryResponse();
    await createController(stateService).saveMealState({
      auth: { user: { id: "A" } }, url: new URL("https://example.test/api/meal-state?expectedUserId=A"),
      request: createJsonRequest(mealState), response,
    });
    expect(stateService.saveMealState).toHaveBeenCalledWith({ id: "A" }, mealState, { source: "test" });
    expect(JSON.parse(response.body)).toMatchObject({ ok: true, meal: mealState });
  });

  it("rejects a draft save from a changed account and strips the expected owner from profile data", async () => {
    const profile = { onboardingDraft: null };
    const stateService = { saveProfileState: vi.fn(), getProfileState: vi.fn(async () => profile), getSnapshotMeta: vi.fn(async () => null) };
    const controller = createController(stateService);
    await expect(controller.saveProfileState({ auth: { user: { id: "B" } }, request: createJsonRequest({ ...profile, expectedUserId: "A" }), response: new MemoryResponse() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(stateService.saveProfileState).not.toHaveBeenCalled();
    await controller.saveProfileState({ auth: { user: { id: "A" } }, request: createJsonRequest({ ...profile, expectedUserId: "A" }), response: new MemoryResponse() });
    expect(stateService.saveProfileState).toHaveBeenCalledWith({ id: "A" }, profile, { source: "test" });
  });
  it("guards reward actions against a changed cookie-session owner", async () => {
    const stateService = { reconcileCompanionProgress: vi.fn() };
    await expect(createController(stateService).reconcileCompanionProgress({
      params: { expectedUserId: "A" }, auth: { user: { id: "B" } }, response: new MemoryResponse(), request: createJsonRequest({}),
    })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(stateService.reconcileCompanionProgress).not.toHaveBeenCalled();
  });

  it("refuses browser claims rather than forwarding XP, coins or reward events", async () => {
    const stateService = { reconcileCompanionProgress: vi.fn() };
    await expect(createController(stateService).reconcileCompanionProgress({
      params: { expectedUserId: "A" }, auth: { user: { id: "A" } }, response: new MemoryResponse(), request: createJsonRequest({ event: "meal_added", coins: 999 }),
    })).rejects.toMatchObject({ code: "INVALID_COMPANION_ACTION" });
    expect(stateService.reconcileCompanionProgress).not.toHaveBeenCalled();
  });

  it("returns a private owner/version-bound progress receipt", async () => {
    const stateService = { reconcileCompanionProgress: vi.fn(async () => ({ state: { xp: 10, coins: 2, ownedItemIds: [], equippedItemIds: [] },
      appearanceKind: null, revision: 2, awardedEvents: ["meal_added"], changed: true })), getSnapshotMeta: vi.fn(async () => null) };
    const response = new MemoryResponse();
    await createController(stateService).reconcileCompanionProgress({ params: { expectedUserId: "A" }, auth: { user: { id: "A" } }, response, request: createJsonRequest({}) });
    expect(response.headers["Cache-Control"]).toBe("no-store");
    expect(JSON.parse(response.body)).toMatchObject({ userId: "A", revision: 2, companion: { serverUserId: "A", serverRevision: 2, coins: 2 }, awardedEvents: ["meal_added"] });
  });

  it("keeps a confirmed meal response successful when optional progress cannot be confirmed", async () => {
    const stateService = { ...createStateService(createMealState()), getCompanionState: vi.fn(async () => { throw new Error("private failure"); }) };
    const response = new MemoryResponse();
    await createController(stateService).addMealEntries({ request: createJsonRequest({ entries: [{}] }), response, auth: { user: { id: "A" } } });
    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.body)).toMatchObject({ ok: true, companionSync: "pending", meal: createMealState() });
    expect(response.body).not.toContain("private failure");
  });

  it("returns the canonical backend meal state after adding meal entries", async () => {
    const mealState = createMealState();
    const stateService = createStateService(mealState);
    const response = new MemoryResponse();

    await createController(stateService).addMealEntries({
      request: createJsonRequest({
        entries: [{ product: { id: "product-1", name: "Oatmeal" }, quantity: 100 }],
      }),
      response,
      auth: { user: { id: "user-1" } },
    });

    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.body)).toEqual({
      ok: true,
      companionSync: "pending",
      meal: mealState,
      meta: {
        updatedAt: "2026-07-10T10:00:00.000Z",
        mealUpdatedAt: "2026-07-10T10:00:00.000Z",
        communityUpdatedAt: "2026-07-10T10:00:00.000Z",
      },
    });
    expect(stateService.addMealEntries).toHaveBeenCalledWith(
      { id: "user-1" },
      { entries: [{ product: { id: "product-1", name: "Oatmeal" }, quantity: 100 }] },
      { source: "test" }
    );
  });

  it("returns the canonical backend meal state after saving a meal product", async () => {
    const mealState = createMealState();
    const stateService = createStateService(mealState);
    const response = new MemoryResponse();

    await createController(stateService).upsertMealProduct({
      request: createJsonRequest({ id: "product-1", name: "Yogurt" }),
      response,
      auth: { user: { id: "user-1" } },
      params: { bucket: "saved" },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      ok: true,
      companionSync: "pending",
      meal: mealState,
      meta: {
        updatedAt: "2026-07-10T10:00:00.000Z",
        mealUpdatedAt: "2026-07-10T10:00:00.000Z",
        communityUpdatedAt: "2026-07-10T10:00:00.000Z",
      },
    });
    expect(stateService.upsertMealProduct).toHaveBeenCalledWith(
      { id: "user-1" },
      "saved",
      { id: "product-1", name: "Yogurt" },
      { source: "test" }
    );
  });

  it("returns the canonical backend community state after saving community changes", async () => {
    const mealState = createMealState();
    const communityState = createCommunityState();
    const stateService = createStateService(mealState, communityState);
    const response = new MemoryResponse();
    const communityDraft = {
      friends: [{ id: "friend-local-1", name: "Local friend", status: "offline" }],
    };

    await createController(stateService).saveCommunityState({
      request: createJsonRequest(communityDraft),
      response,
      auth: { user: { id: "user-1" } },
    });

    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      ok: true,
      companionSync: "pending",
      community: communityState,
      meta: {
        updatedAt: "2026-07-10T10:00:00.000Z",
        mealUpdatedAt: "2026-07-10T10:00:00.000Z",
        communityUpdatedAt: "2026-07-10T10:00:00.000Z",
      },
    });
    expect(stateService.saveCommunityState).toHaveBeenCalledWith(
      { id: "user-1" },
      communityDraft,
      { source: "test" }
    );
  });
});
