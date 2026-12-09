import { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { createStateController } from "./state.controller.mjs";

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

describe("state controller meal mutation contracts", () => {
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
