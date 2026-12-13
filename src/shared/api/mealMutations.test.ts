import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addRemoteMealEntries, addRemoteProductIntake, addRemoteMealTemplate,
  createRemoteProfileSaveScope, pushRemoteMealState, remoteAuthProvider,
  removeRemoteMealEntry, removeRemoteMealProduct, removeRemoteMealTemplate,
  upsertRemoteMealProduct, type RemoteProfileSaveScope,
  fetchRemoteAppState, pushRemoteWaterState, pushRemoteFridgeState,
  analyzeRemoteMealPhoto,
  mutateRemoteMealEntry,
} from "./authRemote";
import { createInitialMealState } from "@features/meal/mealSlice";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { Product } from "@domain/products/types";
import { clearCachedRemoteState, readCachedRemoteMeta, readCachedRemoteSnapshot, setCachedRemoteStateOwner, writeCachedRemoteMeta, writeCachedRemoteSnapshot } from "@shared/lib/remoteStateCache";
import { removeClientStorageItem } from "@shared/lib/clientPersistence";

const OWNER = "meal-http-a";
const OTHER = "meal-http-b";
const ORIGIN = "http://localhost:5217";
const RECEIPT_VERSION = "2026-12-12T13:00:00Z";
const BASE_VERSION = "2026-12-12T12:00:00Z";
const DRAFT_REQUEST_ID = "draft-request";
const STATE_VERSION_HEADER = "X-State-Version";
const NEWER_VERSION = "2026-12-12T14:00:00Z";
const SYNTHETIC_PHOTO = "synthetic-photo";
const product: Product = { id: "meal-http-product", name: "QA oats", unit: "g", source: "Manual", nutrients: createEmptyNutrients() };
const entry = { id: "meal-http-entry", product, quantity: 100, mealType: "breakfast" as const, eatenAt: "2026-12-12T10:00:00Z", origin: "manual" as const };
const meal = { ...createInitialMealState(), items: [entry] };
const template = { id: "meal-http-template", name: "QA breakfast", mealType: entry.mealType, items: [{ product, quantity: 100 }], createdAt: entry.eatenAt };
const cases = [
  { name: "replace", path: "/meal-state", run: (scope?: RemoteProfileSaveScope) => pushRemoteMealState(meal, scope) },
  { name: "add", path: "/meal-entries", run: (scope?: RemoteProfileSaveScope) => addRemoteMealEntries([entry], scope) },
  { name: "intake", path: "/meal/product-intake", run: (scope?: RemoteProfileSaveScope) => addRemoteProductIntake({ source: "manual", product, quantity: 100, mealType: entry.mealType, idempotencyKey: entry.id }, scope) },
  { name: "delete", path: `/meal-entries/${entry.id}`, run: (scope?: RemoteProfileSaveScope) => removeRemoteMealEntry(entry.id, scope) },
  { name: "template", path: "/meal-templates", run: (scope?: RemoteProfileSaveScope) => addRemoteMealTemplate(template, scope) },
  { name: "deleteTemplate", path: `/meal-templates/${template.id}`, run: (scope?: RemoteProfileSaveScope) => removeRemoteMealTemplate(template.id, scope) },
  { name: "saveProduct", path: "/meal-products/saved", run: (scope?: RemoteProfileSaveScope) => upsertRemoteMealProduct("saved", product, scope) },
  { name: "deleteProduct", path: `/meal-products/saved/${product.id}`, run: (scope?: RemoteProfileSaveScope) => removeRemoteMealProduct("saved", product.id, scope) },
];
const snapshot = () => ({ profile: null, meal: createInitialMealState(), water: null, fridge: null, community: null, updatedAt: BASE_VERSION });
const response = () => new Response(JSON.stringify({ ok: true, meal, meta: { updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION } }));
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  vi.stubGlobal("window", { location: { hostname: "localhost", origin: ORIGIN } });
  clearCachedRemoteState();
  fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: OWNER, name: "QA", email: "meal-http@example.test" }, snapshot: snapshot() })));
  vi.stubGlobal("fetch", fetchMock);
  await remoteAuthProvider.login("meal-http@example.test", "synthetic-unit-fixture");
});
afterEach(() => {
  setCachedRemoteStateOwner(null); clearCachedRemoteState();
  removeClientStorageItem("smart-nutrition.auth-session-hint"); removeClientStorageItem("smart-nutrition.remote-base-url");
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

describe("owner-bound canonical meal HTTP mutations", () => {
  it.each(["save", "discard", "apply"] as const)("confirms %s only through the dedicated owner-bound command and matching receipt", async (operation) => {
    const body = { requestId: DRAFT_REQUEST_ID, expectedRevision: null, originalEntry: entry,
      input: { product, quantityInput: "", mealType: entry.mealType, searchQuery: "QA" } };
    const draft = { ...body.input, entryId: entry.id, ownerUserId: OWNER, requestId: body.requestId,
      revision: RECEIPT_VERSION, updatedAt: RECEIPT_VERSION, originalFingerprint: "a".repeat(64) };
    const canonical = { ...meal, entryDrafts: operation === "save" ? [draft] : [],
      entryDraftReceipts: [{ requestId: body.requestId, ownerUserId: OWNER, commandHash: "b".repeat(64), updatedAt: RECEIPT_VERSION }] };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: canonical, meta: { updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION } })));
    expect(await mutateRemoteMealEntry(operation, entry.id, body, BASE_VERSION, createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: true, meal: canonical });
    const [url, options] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(new URL(url).pathname).toBe(`/api/${operation === "apply" ? "meal-entries" : "meal-entry-drafts"}/${entry.id}`);
    expect(new URL(url).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.method).toBe(operation === "apply" ? "PATCH" : operation === "discard" ? "DELETE" : "PUT");
    expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
    expect(readCachedRemoteSnapshot()?.meal).toEqual(canonical);
  });
  it.each(["old-backend", "missing-ack", "wrong-owner", "missing-drafts"])("does not cache or fall back on a %s draft receipt", async (failure) => {
    const before = readCachedRemoteSnapshot();
    const raw = { ...meal, entryDrafts: [], entryDraftReceipts: failure === "missing-ack" ? [] :
      [{ requestId: DRAFT_REQUEST_ID, ownerUserId: failure === "wrong-owner" ? OTHER : OWNER, commandHash: "b".repeat(64), updatedAt: RECEIPT_VERSION }] };
    if (failure === "missing-drafts") delete (raw as { entryDrafts?: unknown[] }).entryDrafts;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: raw, meta: { updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION } }), { status: failure === "old-backend" ? 404 : 200 }));
    expect(await mutateRemoteMealEntry("discard", entry.id, { requestId: DRAFT_REQUEST_ID, expectedRevision: RECEIPT_VERSION },
      BASE_VERSION, createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });
  it("keeps the original draft command version even when the local metadata advances before a deliberate retry", async () => {
    writeCachedRemoteMeta({ updatedAt: NEWER_VERSION });
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 409 }));
    await mutateRemoteMealEntry("discard", entry.id, { requestId: "same-request", expectedRevision: RECEIPT_VERSION },
      BASE_VERSION, createRemoteProfileSaveScope(OWNER));
    const options = fetchMock.mock.calls[1]![1] as RequestInit;
    expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
  });
  it("binds photo analysis to its current owner and supports cancellation", async () => {
    const data = { dishName: "QA meal", items: [] };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(data)));
    const controller = new AbortController();
    const scope = createRemoteProfileSaveScope(OWNER, controller.signal);
    expect(await analyzeRemoteMealPhoto("data:image/png;base64,AA==", "dinner", "en", scope)).toEqual(data);
    const [url, options] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(new URL(url).pathname).toBe("/api/photo-analysis");
    expect(new URL(url).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([200, 401])("does not return or refresh an old photo analysis for a replacement owner (%s)", async (status) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = analyzeRemoteMealPhoto(SYNTHETIC_PHOTO, "dinner", "en");
    setCachedRemoteStateOwner(OTHER);
    finish(new Response(JSON.stringify({ dishName: "Old photo" }), { status }));
    expect(await pending).toBeNull(); expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not replay a photo request when token refresh restores a different owner", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: OTHER }, snapshot: snapshot() })));
    expect(await analyzeRemoteMealPhoto(SYNTHETIC_PHOTO, "dinner", "en")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("refuses an aborted photo request before transport", async () => {
    const controller = new AbortController(); const scope = createRemoteProfileSaveScope(OWNER, controller.signal);
    controller.abort();
    expect(await analyzeRemoteMealPhoto(SYNTHETIC_PHOTO, "dinner", "en", scope)).toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each([200, 401])("does not cache or refresh a full snapshot for a replacement owner (%s)", async (status) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = fetchRemoteAppState({ force: true, preferCache: true });
    setCachedRemoteStateOwner(OTHER); const other = { ...snapshot(), updatedAt: NEWER_VERSION }; writeCachedRemoteSnapshot(other);
    finish(status === 200 ? new Response(JSON.stringify({ ...snapshot(), updatedAt: RECEIPT_VERSION })) : new Response("{}", { status }));
    expect(await pending).toBeNull(); expect(readCachedRemoteSnapshot()).toEqual(other);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects a full snapshot from a previous login of the same account", async () => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = fetchRemoteAppState({ force: true });
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OWNER);
    finish(new Response(JSON.stringify({ ...snapshot(), updatedAt: RECEIPT_VERSION })));
    expect(await pending).toBeNull(); expect(readCachedRemoteSnapshot()).toEqual(snapshot());
  });

  it.each([true, false])("rejects an older full snapshot even with cacheResult=%s", async (cacheResult) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = fetchRemoteAppState({ force: true, cacheResult });
    const latest = { ...snapshot(), updatedAt: NEWER_VERSION }; writeCachedRemoteSnapshot(latest);
    finish(new Response(JSON.stringify({ ...snapshot(), updatedAt: RECEIPT_VERSION })));
    expect(await pending).toBeNull(); expect(readCachedRemoteSnapshot()).toEqual(latest);
  });

  it("returns an uncached canonical snapshot only to its still-current caller", async () => {
    const confirmed = { ...snapshot(), updatedAt: RECEIPT_VERSION };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect(await fetchRemoteAppState({ force: true, cacheResult: false })).toEqual(confirmed);
    expect(readCachedRemoteSnapshot()).toEqual(snapshot());
  });

  it.each([
    { name: "water", run: (scope: RemoteProfileSaveScope) => pushRemoteWaterState({}, scope) },
    { name: "fridge", run: (scope: RemoteProfileSaveScope) => pushRemoteFridgeState({}, scope) },
  ])("binds queued $name HTTP writes to the original owner", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(response());
    expect((await run(createRemoteProfileSaveScope(OWNER))).ok).toBe(true);
    expect(new URL(fetchMock.mock.calls[1]![0]).searchParams.get("expectedUserId")).toBe(OWNER);
  });

  it.each([
    { name: "water", run: (scope: RemoteProfileSaveScope) => pushRemoteWaterState({}, scope) },
    { name: "fridge", run: (scope: RemoteProfileSaveScope) => pushRemoteFridgeState({}, scope) },
  ])("does not replay a queued $name write when 401 refresh restores another owner", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    const other = { ...snapshot(), updatedAt: NEWER_VERSION };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: OTHER }, snapshot: other })));
    expect((await run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3); expect(readCachedRemoteSnapshot()).toEqual(other);
  });

  it.each(cases)("binds $name to its original owner even without an explicit scope", async ({ path, run }) => {
    fetchMock.mockResolvedValueOnce(response());
    expect((await run()).ok).toBe(true);
    const [url, options] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(new URL(url).pathname).toBe(`/api${path}`);
    expect(new URL(url).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.credentials).toBe("include");
  });

  it.each(cases.flatMap((item) => [200, 401].map((status) => ({ ...item, status }))))(
    "does not cache or retry late $name ($status) in another account", async ({ run, status }) => {
      let finish!: (value: Response) => void;
      fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
      const pending = run();
      setCachedRemoteStateOwner(OTHER);
      const other = snapshot(); writeCachedRemoteSnapshot(other);
      finish(status === 200 ? response() : new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status }));
      expect((await pending).ok).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(readCachedRemoteSnapshot()).toEqual(other);
    }
  );

  it.each(cases)("does not replay $name when token refresh restores a different account", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }));
    const other = snapshot();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: OTHER }, snapshot: other })));
    expect((await run()).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(readCachedRemoteSnapshot()).toEqual(other);
  });

  it("honors an explicitly aborted scope before sending any meal command", async () => {
    const controller = new AbortController();
    const scope = createRemoteProfileSaveScope(OWNER, controller.signal);
    controller.abort();
    expect((await addRemoteMealEntries([entry], scope)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(cases)("preserves the original version for $name across same-owner refresh", async ({ run }) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ code: "INVALID_CREDENTIALS" }), { status: 401 }));
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ user: { id: OWNER },
      snapshot: { ...snapshot(), updatedAt: "2026-12-12T12:30:00Z" } })));
    fetchMock.mockResolvedValueOnce(response());
    expect((await run()).ok).toBe(true);
    for (const [, options] of [fetchMock.mock.calls[1]!, fetchMock.mock.calls[3]!] as [string, RequestInit][]) {
      expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(snapshot().updatedAt);
    }
  });

  it.each(cases)("does not cache a late $name receipt over a newer same-owner version", async ({ run }) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = run();
    const latest = { ...snapshot(), meal: { ...meal, items: [{ ...entry, quantity: 250 }] },
      updatedAt: NEWER_VERSION, mealUpdatedAt: NEWER_VERSION };
    writeCachedRemoteSnapshot(latest);
    const meta = readCachedRemoteMeta({ allowStale: true });
    finish(response());
    expect(await pending).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()).toEqual(latest);
    expect(readCachedRemoteMeta({ allowStale: true })).toEqual(meta);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an older meal version even when its overall version is newer", async () => {
    writeCachedRemoteMeta({ updatedAt: BASE_VERSION, mealUpdatedAt: NEWER_VERSION });
    fetchMock.mockResolvedValueOnce(response());
    expect(await addRemoteMealEntries([entry])).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()?.meal).toEqual(snapshot().meal);
  });

  it("keeps the newer confirmed diary when two concurrent replies arrive in reverse order", async () => {
    let finishFirst!: (value: Response) => void;
    let finishSecond!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finishFirst = resolve; }));
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finishSecond = resolve; }));
    const first = addRemoteMealEntries([entry]);
    const second = addRemoteMealEntries([{ ...entry, id: "second-command" }]);
    const confirmed = { ...meal, items: [entry, { ...entry, id: "second-command" }] };
    finishSecond(new Response(JSON.stringify({ ok: true, meal: confirmed,
      meta: { updatedAt: NEWER_VERSION, mealUpdatedAt: NEWER_VERSION } })));
    expect((await second).ok).toBe(true);
    finishFirst(response());
    expect(await first).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()?.meal).toEqual(confirmed);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects an unversioned receipt instead of replacing a versioned diary", async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, meal })));
    expect(await addRemoteMealEntries([entry])).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()).toEqual(snapshot());
  });

  it("never rolls back a newer water/profile version when a meal receipt arrives late", async () => {
    const newerMeta = { updatedAt: NEWER_VERSION, waterUpdatedAt: NEWER_VERSION };
    writeCachedRemoteMeta(newerMeta);
    fetchMock.mockResolvedValueOnce(response());
    expect(await addRemoteMealEntries([entry])).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteMeta({ allowStale: true })).toEqual(newerMeta);
  });

  it("caches all canonical metadata together with a confirmed meal", async () => {
    const meta = { updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION,
      waterUpdatedAt: "2026-12-12T12:40:00Z", profileUpdatedAt: "2026-12-12T12:30:00Z" };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, meal, meta })));
    expect((await addRemoteMealEntries([entry])).ok).toBe(true);
    expect(readCachedRemoteSnapshot()).toMatchObject({ meal, ...meta });
    expect(readCachedRemoteMeta({ allowStale: true })).toMatchObject(meta);
  });

  it("does not replace a whole diary without a known cloud version", async () => {
    clearCachedRemoteState();
    expect(await pushRemoteMealState(meal)).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
