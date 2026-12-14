import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addRemoteMealEntries, addRemoteProductIntake, addRemoteMealTemplate,
  createRemoteProfileSaveScope, pushRemoteMealState, remoteAuthProvider,
  removeRemoteMealEntry, removeRemoteMealProduct, removeRemoteMealTemplate,
  upsertRemoteMealProduct, type RemoteProfileSaveScope,
  fetchRemoteAppState, pushRemoteWaterState, pushRemoteFridgeState,
  analyzeRemoteMealPhoto,
  mutateRemoteMealEntry,
  mutateRemoteMealIntakeDraft,
  type ProductIntakePayload,
} from "./authRemote";
import type { MealIntakeDraft, MealIntakeDraftCommandBody } from "../../../contracts/mealEntryDraft.mjs";
import { createInitialMealState } from "@features/meal/mealSlice";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { Product } from "@domain/products/types";
import type { MealEntry } from "@domain/meal/types";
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
const INTAKE_DRAFT_ID = "product-draft";
const INTAKE_COMPLETION_ID = "intake-draft:product-draft:revision";
const INTAKE_ENDPOINT = "/meal/product-intake";
const OTHER_PRODUCT_NAME = "Other food";
const product: Product = { id: "meal-http-product", name: "QA oats", unit: "g", source: "Manual", nutrients: createEmptyNutrients() };
const entry = { id: "meal-http-entry", product, quantity: 100, mealType: "breakfast" as const, eatenAt: "2026-12-12T10:00:00Z", origin: "manual" as const };
const meal = { ...createInitialMealState(), items: [entry] };
const template = { id: "meal-http-template", name: "QA breakfast", mealType: entry.mealType, items: [{ product, quantity: 100 }], createdAt: entry.eatenAt };
const cases = [
  { name: "replace", path: "/meal-state", run: (scope?: RemoteProfileSaveScope) => pushRemoteMealState(meal, scope) },
  { name: "add", path: "/meal-entries", run: (scope?: RemoteProfileSaveScope) => addRemoteMealEntries([entry], scope) },
  { name: "intake", path: INTAKE_ENDPOINT, run: (scope?: RemoteProfileSaveScope) => addRemoteProductIntake({ source: "manual", product, quantity: 100, mealType: entry.mealType, idempotencyKey: entry.id }, scope) },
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

const intakeInput = () => ({ product: { ...product }, quantityInput: "", mealType: entry.mealType, origin: entry.origin });
const intakeDraft = (): MealIntakeDraft => ({ ...intakeInput(), draftId: INTAKE_DRAFT_ID, ownerUserId: OWNER,
  requestId: DRAFT_REQUEST_ID, revision: RECEIPT_VERSION, updatedAt: RECEIPT_VERSION });
const intakeReceipt = (requestId = DRAFT_REQUEST_ID) => ({ requestId, ownerUserId: OWNER,
  commandHash: "b".repeat(64), updatedAt: RECEIPT_VERSION });
const intakeEntry = (): MealEntry => ({ ...entry });
const intakeMeal = (intakeDrafts: MealIntakeDraft[] = [], requestId = DRAFT_REQUEST_ID) => ({ ...meal,
  items: [intakeEntry()], entryDrafts: [], entryDraftReceipts: [], intakeDrafts, intakeDraftReceipts: [intakeReceipt(requestId)] });
const intakeMeta = () => ({ updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION });
const completionPayload = (): ProductIntakePayload => ({ source: "manual", product: { ...product }, quantity: entry.quantity,
  mealType: entry.mealType, idempotencyKey: INTAKE_COMPLETION_ID,
  draftCompletion: { draftId: INTAKE_DRAFT_ID, expectedRevision: BASE_VERSION, baseVersion: BASE_VERSION } });
const completionResponse = () => ({ ok: true, meal: intakeMeal([], INTAKE_COMPLETION_ID), entry: intakeEntry(), product: { ...product },
  outcomes: { mealAdded: true, librarySaved: false, catalogAccepted: false, catalogFailedRetryable: false }, meta: intakeMeta() });
const intakeCommands = [
  { name: "save", run: (scope: RemoteProfileSaveScope) => mutateRemoteMealIntakeDraft("save", INTAKE_DRAFT_ID,
    { requestId: DRAFT_REQUEST_ID, expectedRevision: null, input: intakeInput() }, BASE_VERSION, scope),
  response: () => ({ meal: intakeMeal([intakeDraft()]), meta: intakeMeta() }) },
  { name: "discard", run: (scope: RemoteProfileSaveScope) => mutateRemoteMealIntakeDraft("discard", INTAKE_DRAFT_ID,
    { requestId: DRAFT_REQUEST_ID, expectedRevision: BASE_VERSION }, BASE_VERSION, scope),
  response: () => ({ meal: intakeMeal(), meta: intakeMeta() }) },
  { name: "complete", run: (scope: RemoteProfileSaveScope) => addRemoteProductIntake(completionPayload(), scope), response: completionResponse },
];

describe("D2 owner-bound product draft transport", () => {
  it.each(["save", "discard"] as const)("confirms %s without advancing meal intake time", async (operation) => {
    const body: MealIntakeDraftCommandBody = { requestId: DRAFT_REQUEST_ID, expectedRevision: operation === "save" ? null : BASE_VERSION,
      ...(operation === "save" ? { input: intakeInput() } : {}) };
    const canonical = intakeMeal(operation === "save" ? [intakeDraft()] : []);
    const meta = { updatedAt: RECEIPT_VERSION, mealUpdatedAt: BASE_VERSION };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: canonical, meta })));
    expect(await mutateRemoteMealIntakeDraft(operation, INTAKE_DRAFT_ID, body, BASE_VERSION, createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: true, meta });
  });
  it.each(["save", "discard"] as const)("accepts %s before the first meal intake time exists", async (operation) => {
    const body: MealIntakeDraftCommandBody = { requestId: DRAFT_REQUEST_ID, expectedRevision: operation === "save" ? null : BASE_VERSION,
      ...(operation === "save" ? { input: intakeInput() } : {}) };
    const canonical = { ...intakeMeal(operation === "save" ? [intakeDraft()] : []), items: [] };
    const meta = { updatedAt: RECEIPT_VERSION, mealUpdatedAt: null };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: canonical, meta })));
    expect(await mutateRemoteMealIntakeDraft(operation, INTAKE_DRAFT_ID, body, BASE_VERSION, createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: true, meta });
  });
  it.each([BASE_VERSION, null, undefined])("does not confirm apply with a stale or absent meal intake time (%s)", async (mealUpdatedAt) => {
    const confirmed = { ...completionResponse(), meta: { updatedAt: RECEIPT_VERSION, mealUpdatedAt } };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect((await addRemoteProductIntake(completionPayload())).ok).toBe(false);
  });
  it.each(["save", "discard"] as const)("confirms %s with a validated receipt and preserves the frozen request", async (operation) => {
    const body: MealIntakeDraftCommandBody = { requestId: DRAFT_REQUEST_ID, expectedRevision: operation === "save" ? null : BASE_VERSION,
      ...(operation === "save" ? { input: intakeInput() } : {}) };
    const canonical = intakeMeal(operation === "save" ? [intakeDraft()] : []);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: canonical, meta: intakeMeta() })));
    expect(await mutateRemoteMealIntakeDraft(operation, INTAKE_DRAFT_ID, body, BASE_VERSION,
      createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: true, meal: canonical });
    const [url, options] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(new URL(url).pathname).toBe(`/api/meal-intake-drafts/${INTAKE_DRAFT_ID}`);
    expect(new URL(url).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.method).toBe(operation === "save" ? "PUT" : "DELETE");
    expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
    expect(JSON.parse(String(options.body))).toEqual(body);
    expect(readCachedRemoteSnapshot()?.meal).toEqual(canonical);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    "missingDrafts", "missingReceipts", "missing-d1-drafts", "missing-d1-receipts", "missing-items", "missingAck", "wrongRequest",
    "wrongOwner", "malformed-hash", "duplicate-ack", "foreign-draft", "missingVersion", "missing-meal-version", "future-ack", "old-ack",
  ])("rejects %s before caching a product draft receipt", async (failure) => {
    const before = readCachedRemoteSnapshot(), meta = readCachedRemoteMeta({ allowStale: true });
    const raw = intakeMeal() as { items?: unknown[]; entryDrafts?: unknown[]; entryDraftReceipts?: unknown[];
      intakeDrafts?: MealIntakeDraft[]; intakeDraftReceipts?: ReturnType<typeof intakeReceipt>[] };
    const responseMeta: { updatedAt?: string; mealUpdatedAt?: string } = intakeMeta();
    switch (failure) {
      case "missingDrafts": delete raw.intakeDrafts; break;
      case "missingReceipts": delete raw.intakeDraftReceipts; break;
      case "missing-d1-drafts": delete raw.entryDrafts; break;
      case "missing-d1-receipts": delete raw.entryDraftReceipts; break;
      case "missing-items": delete raw.items; break;
      case "missingAck": raw.intakeDraftReceipts = []; break;
      case "wrongRequest": raw.intakeDraftReceipts = [intakeReceipt("unrelated-request")]; break;
      case "wrongOwner": raw.intakeDraftReceipts![0]!.ownerUserId = OTHER; break;
      case "malformed-hash": raw.intakeDraftReceipts![0]!.commandHash = "invalid"; break;
      case "duplicate-ack": raw.intakeDraftReceipts!.push(intakeReceipt()); break;
      case "foreign-draft": raw.intakeDrafts = [{ ...intakeDraft(), ownerUserId: OTHER }]; break;
      case "missingVersion": delete responseMeta.updatedAt; break;
      case "missing-meal-version": delete responseMeta.mealUpdatedAt; break;
      case "future-ack": raw.intakeDraftReceipts![0]!.updatedAt = NEWER_VERSION; break;
      case "old-ack": raw.intakeDraftReceipts![0]!.updatedAt = BASE_VERSION; break;
    }
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: raw, meta: responseMeta })));
    expect((await intakeCommands[1]!.run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(before);
    expect(readCachedRemoteMeta({ allowStale: true })).toEqual(meta);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["missing-draft", "wrong-draft", "wrongRequest", "wrong-revision", "wrong-time", "wrongQuantity", "wrongProduct", "wrongMeal", "wrongOrigin"])(
    "does not confirm a saved product draft with %s", async (failure) => {
      const before = readCachedRemoteSnapshot();
      const draft = intakeDraft();
      switch (failure) {
        case "wrong-draft": draft.draftId = "other-draft"; break;
        case "wrongRequest": draft.requestId = "other-request"; break;
        case "wrong-revision": draft.revision = BASE_VERSION; break;
        case "wrong-time": draft.updatedAt = BASE_VERSION; break;
        case "wrongQuantity": draft.quantityInput = "200"; break;
        case "wrongProduct": draft.product = { ...draft.product, name: OTHER_PRODUCT_NAME }; break;
        case "wrongMeal": draft.mealType = "dinner"; break;
        case "wrongOrigin": draft.origin = "barcode"; break;
      }
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: intakeMeal(failure === "missing-draft" ? [] : [draft]), meta: intakeMeta() })));
      expect(await intakeCommands[0]!.run(createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
      expect(readCachedRemoteSnapshot()).toEqual(before);
    }
  );

  it("refuses a discard acknowledgement that still contains the target draft", async () => {
    const before = readCachedRemoteSnapshot();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: intakeMeal([intakeDraft()]), meta: intakeMeta() })));
    expect(await intakeCommands[1]!.run(createRemoteProfileSaveScope(OWNER))).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it("confirms an atomic completion on the existing intake endpoint without an explicit eatenAt", async () => {
    const confirmed = completionResponse();
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect(await addRemoteProductIntake(completionPayload(), createRemoteProfileSaveScope(OWNER))).toEqual(confirmed);
    const [url, options] = fetchMock.mock.calls[1]! as [string, RequestInit];
    expect(new URL(url).pathname).toBe(`/api${INTAKE_ENDPOINT}`);
    expect(new URL(url).searchParams.get("expectedUserId")).toBe(OWNER);
    expect(options.method).toBe("POST");
    expect(JSON.parse(String(options.body))).toEqual(completionPayload());
    expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
    expect(readCachedRemoteSnapshot()?.meal).toEqual(confirmed.meal);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    "remaining-draft", "missingAck", "wrongRequest", "wrongOwner", "missingDrafts", "missingReceipts", "missingEntry", "missing-canonical",
    "duplicate-canonical", "wrongQuantity", "wrongMeal", "wrongProduct", "wrong-response-product", "wrong-canonical-product", "wrong-canonical-quantity",
    "wrong-canonical-meal", "wrong-canonical-time", "invalid-time", "wrongOrigin", "missing-outcomes", "false-outcome", "malformed-outcome", "missingVersion",
  ])("refuses an atomic intake with %s and leaves the cache unchanged", async (failure) => {
    const before = readCachedRemoteSnapshot(), meta = readCachedRemoteMeta({ allowStale: true });
    const confirmed: Partial<ReturnType<typeof completionResponse>> = completionResponse();
    switch (failure) {
      case "remaining-draft": confirmed.meal!.intakeDrafts = [intakeDraft()]; break;
      case "missingAck": confirmed.meal!.intakeDraftReceipts = []; break;
      case "wrongRequest": confirmed.meal!.intakeDraftReceipts = [intakeReceipt()]; break;
      case "wrongOwner": confirmed.meal!.intakeDraftReceipts[0]!.ownerUserId = OTHER; break;
      case "missingDrafts": delete (confirmed.meal as { intakeDrafts?: unknown[] }).intakeDrafts; break;
      case "missingReceipts": delete (confirmed.meal as { intakeDraftReceipts?: unknown[] }).intakeDraftReceipts; break;
      case "missingEntry": delete confirmed.entry; break;
      case "missing-canonical": confirmed.meal!.items = []; break;
      case "duplicate-canonical": confirmed.meal!.items = [entry, entry]; break;
      case "wrongQuantity": confirmed.entry!.quantity = 200; break;
      case "wrongMeal": confirmed.entry!.mealType = "dinner"; break;
      case "wrongProduct": confirmed.entry!.product = { ...product, name: OTHER_PRODUCT_NAME }; break;
      case "wrong-response-product": confirmed.product = { ...product, name: OTHER_PRODUCT_NAME }; break;
      case "wrong-canonical-product": confirmed.meal!.items = [{ ...entry, product: { ...product, name: OTHER_PRODUCT_NAME } }]; break;
      case "wrong-canonical-quantity": confirmed.meal!.items = [{ ...entry, quantity: 200 }]; break;
      case "wrong-canonical-meal": confirmed.meal!.items = [{ ...entry, mealType: "dinner" }]; break;
      case "wrong-canonical-time": confirmed.meal!.items = [{ ...entry, eatenAt: NEWER_VERSION }]; break;
      case "invalid-time": confirmed.entry!.eatenAt = "not-a-date"; break;
      case "wrongOrigin": confirmed.meal!.items = [{ ...entry, origin: "barcode" }]; break;
      case "missing-outcomes": delete confirmed.outcomes; break;
      case "false-outcome": confirmed.outcomes!.mealAdded = false; break;
      case "malformed-outcome": delete (confirmed.outcomes as { librarySaved?: boolean }).librarySaved; break;
      case "missingVersion": delete confirmed.meta; break;
    }
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect((await addRemoteProductIntake(completionPayload(), createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(before);
    expect(readCachedRemoteMeta({ allowStale: true })).toEqual(meta);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not turn a confirmed intake into a food retry when the catalog outcome is retryable", async () => {
    const confirmed = completionResponse();
    confirmed.outcomes.catalogFailedRetryable = true;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect(await addRemoteProductIntake(completionPayload())).toMatchObject({ ok: true, outcomes: { mealAdded: true, catalogFailedRetryable: true } });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it.each(["matches", "missing", "wrong-request"])("keeps food confirmed while checking the catalog acknowledgment: %s", async (kind) => {
    const payload = { ...completionPayload(), options: { submitToCatalog: true } };
    const confirmed = { ...completionResponse(), catalog: { requested: true, accepted: true, failed: false, retryable: false, message: null,
      requestId: payload.idempotencyKey, acknowledgedRequestId: kind === "matches" ? payload.idempotencyKey : kind === "missing" ? "" : "other-request" } };
    confirmed.outcomes.catalogAccepted = true;
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    const result = await addRemoteProductIntake(payload);
    expect(result.ok).toBe(true); expect(result.outcomes?.mealAdded).toBe(true);
    expect(result.outcomes?.catalogAccepted).toBe(kind === "matches");
    expect(result.outcomes?.catalogFailedRetryable).toBe(kind !== "matches");
    expect(result.catalog?.requestId).toBe(payload.idempotencyKey); expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each(["barcode", "recipe"] as const)("accepts canonical %s origin without requiring client intake time", async (origin) => {
    const payload = completionPayload(), confirmed = completionResponse();
    if (origin === "barcode") payload.source = "barcode";
    confirmed.entry.origin = origin;
    confirmed.meal.items = [{ ...confirmed.entry }];
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect((await addRemoteProductIntake(payload)).ok).toBe(true);
  });

  it("rejects a barcode completion acknowledged as a manual intake", async () => {
    const payload = completionPayload(), before = readCachedRemoteSnapshot();
    payload.source = "barcode";
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(completionResponse())));
    expect((await addRemoteProductIntake(payload)).ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(["matches", "differs"])("validates explicit intake time when the canonical timestamp %s", async (outcome) => {
    const payload = { ...completionPayload(), eatenAt: entry.eatenAt };
    const confirmed = completionResponse(), before = readCachedRemoteSnapshot();
    if (outcome === "differs") {
      confirmed.entry.eatenAt = RECEIPT_VERSION;
      confirmed.meal.items = [{ ...confirmed.entry }];
    }
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect((await addRemoteProductIntake(payload)).ok).toBe(outcome === "matches");
    if (outcome === "differs") expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(["save", "complete"])("does not confirm %s when canonical food facts are silently lost", async (operation) => {
    const before = readCachedRemoteSnapshot();
    const detailed = { ...product, facts: { ingredientsText: "Oats and milk", allergens: ["milk"], traces: ["nuts"] } };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(operation === "save" ? intakeCommands[0]!.response() : completionResponse())));
    const result = operation === "save" ? await mutateRemoteMealIntakeDraft("save", INTAKE_DRAFT_ID,
      { requestId: DRAFT_REQUEST_ID, expectedRevision: null, input: { ...intakeInput(), product: detailed } }, BASE_VERSION, createRemoteProfileSaveScope(OWNER))
      : await addRemoteProductIntake({ ...completionPayload(), product: detailed });
    expect(result.ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(["invalidBase", "invalidRevision", "futureRevision", "missingRevision"])("refuses %s completion context before transport", async (failure) => {
    const payload = completionPayload();
    switch (failure) {
      case "invalidBase": payload.draftCompletion!.baseVersion = "invalid"; break;
      case "invalidRevision": payload.draftCompletion!.expectedRevision = "invalid"; break;
      case "futureRevision": payload.draftCompletion!.expectedRevision = NEWER_VERSION; break;
      case "missingRevision": delete (payload.draftCompletion as { expectedRevision?: string }).expectedRevision; break;
    }
    expect((await addRemoteProductIntake(payload)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(["invalidBase", "invalidRevision", "futureRevision", "missingRevision"])("refuses %s product draft context before transport", async (failure) => {
    const baseVersion = failure === "invalidBase" ? "invalid" : BASE_VERSION;
    const expectedRevision = failure === "missingRevision" ? null : failure === "futureRevision" ? NEWER_VERSION
      : failure === "invalidRevision" ? "invalid" : BASE_VERSION;
    expect((await mutateRemoteMealIntakeDraft("discard", INTAKE_DRAFT_ID, { requestId: DRAFT_REQUEST_ID, expectedRevision },
      baseVersion, createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(["manual", "recipe"] as const)("checks a restored recipe draft against %s completion origin", async (origin) => {
    const draft: MealIntakeDraft = { ...intakeDraft(), origin: "recipe", revision: BASE_VERSION, updatedAt: BASE_VERSION };
    const before = { ...snapshot(), meal: intakeMeal([draft]) };
    writeCachedRemoteSnapshot(before);
    const confirmed = completionResponse();
    confirmed.entry.origin = origin;
    confirmed.meal.items = [{ ...confirmed.entry }];
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(confirmed)));
    expect((await addRemoteProductIntake(completionPayload())).ok).toBe(origin === "recipe");
    if (origin === "manual") expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(intakeCommands)("does not replay, replace or cache an unsupported $name command", async ({ run }) => {
    const before = readCachedRemoteSnapshot();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 501 }));
    expect((await run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(intakeCommands)("does not automatically refresh or replay a $name command on 401", async ({ run }) => {
    const before = readCachedRemoteSnapshot();
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 401 }));
    expect((await run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(intakeCommands)("does not retry or fall back on a timeout during $name", async ({ run }) => {
    const before = readCachedRemoteSnapshot();
    fetchMock.mockRejectedValueOnce(new DOMException("Synthetic timeout", "TimeoutError"));
    expect((await run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readCachedRemoteSnapshot()).toEqual(before);
  });

  it.each(intakeCommands)("rejects $name from an old owner before transport", async ({ run }) => {
    const scope = createRemoteProfileSaveScope(OWNER);
    setCachedRemoteStateOwner(OTHER);
    expect((await run(scope)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it.each(intakeCommands.flatMap((command) => [200, 401].map((status) => ({ ...command, status })) ))(
    "rejects a late $name reply ($status) after an account switch", async ({ run, response: confirmed, status }) => {
      let finish!: (value: Response) => void;
      fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
      const pending = run(createRemoteProfileSaveScope(OWNER));
      setCachedRemoteStateOwner(OTHER);
      const other = { ...snapshot(), updatedAt: NEWER_VERSION }; writeCachedRemoteSnapshot(other);
      finish(new Response(JSON.stringify(confirmed()), { status }));
      expect((await pending).ok).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(readCachedRemoteSnapshot()).toEqual(other);
    }
  );

  it.each(intakeCommands)("rejects a $name reply from a previous login of the same account", async ({ run, response: confirmed }) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = run(createRemoteProfileSaveScope(OWNER));
    setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(OWNER);
    finish(new Response(JSON.stringify(confirmed())));
    expect((await pending).ok).toBe(false);
    expect(readCachedRemoteSnapshot()).toEqual(snapshot());
  });

  it.each(intakeCommands)("does not cache an older $name receipt over newer metadata", async ({ run, response: confirmed }) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = run(createRemoteProfileSaveScope(OWNER));
    const latest = { ...snapshot(), updatedAt: NEWER_VERSION, mealUpdatedAt: NEWER_VERSION };
    writeCachedRemoteSnapshot(latest);
    finish(new Response(JSON.stringify(confirmed())));
    expect(await pending).toMatchObject({ ok: false, code: "STATE_CONFLICT" });
    expect(readCachedRemoteSnapshot()).toEqual(latest);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the completion's original version and identity on a deliberate retry after a technical failure", async () => {
    const payload = completionPayload();
    fetchMock.mockRejectedValueOnce(new TypeError("Network unavailable"));
    expect((await addRemoteProductIntake(payload)).ok).toBe(false);
    writeCachedRemoteMeta({ updatedAt: NEWER_VERSION, mealUpdatedAt: NEWER_VERSION });
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 409 }));
    expect((await addRemoteProductIntake(payload)).ok).toBe(false);
    for (const [, options] of fetchMock.mock.calls.slice(1) as [string, RequestInit][]) {
      expect(new Headers(options.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
      expect(JSON.parse(String(options.body))).toEqual(payload);
    }
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each(["save", "discard"] as const)("keeps a frozen %s command across deliberate retries even when metadata advances", async (operation) => {
    const command = intakeCommands.find((item) => item.name === operation)!;
    fetchMock.mockRejectedValueOnce(new TypeError("Network unavailable"));
    expect((await command.run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    writeCachedRemoteMeta({ updatedAt: NEWER_VERSION, mealUpdatedAt: NEWER_VERSION });
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 409 }));
    expect((await command.run(createRemoteProfileSaveScope(OWNER))).ok).toBe(false);
    const [, first] = fetchMock.mock.calls[1]! as [string, RequestInit];
    const [, second] = fetchMock.mock.calls[2]! as [string, RequestInit];
    expect(first.body).toBe(second.body);
    expect(new Headers(first.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
    expect(new Headers(second.headers).get(STATE_VERSION_HEADER)).toBe(BASE_VERSION);
  });

  it.each(["save", "complete"])("validates frozen %s JSON despite later caller edits", async (operation) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const body = { requestId: DRAFT_REQUEST_ID, expectedRevision: null, input: intakeInput() };
    const payload = completionPayload();
    const pending = operation === "save" ? mutateRemoteMealIntakeDraft("save", INTAKE_DRAFT_ID, body, BASE_VERSION, createRemoteProfileSaveScope(OWNER))
      : addRemoteProductIntake(payload);
    body.input.quantityInput = "200"; body.input.product.name = "Changed after sending";
    payload.quantity = 200; payload.product!.name = "Changed after sending";
    finish(new Response(JSON.stringify(operation === "save" ? intakeCommands[0]!.response() : completionResponse())));
    expect((await pending).ok).toBe(true);
  });

  it.each(intakeCommands)("supports cancellation before $name transport", async ({ run }) => {
    const controller = new AbortController(); const scope = createRemoteProfileSaveScope(OWNER, controller.signal);
    controller.abort();
    expect((await run(scope)).ok).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });
});
afterEach(() => {
  setCachedRemoteStateOwner(null); clearCachedRemoteState();
  removeClientStorageItem("smart-nutrition.auth-session-hint"); removeClientStorageItem("smart-nutrition.remote-base-url");
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

describe("owner-bound canonical meal HTTP mutations", () => {
  it.each(["save", "discard", "apply"] as const)("confirms %s only through the dedicated owner-bound command and matching receipt", async (operation) => {
    const body = { requestId: DRAFT_REQUEST_ID, expectedRevision: operation === "save" ? null : RECEIPT_VERSION, originalEntry: entry,
      input: { product, quantityInput: operation === "apply" ? "100" : "", mealType: entry.mealType, searchQuery: "QA" } };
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
  it.each(["missing-entry", "changed-quantity", "missing-version"])("does not confirm or cache a %s apply receipt", async (failure) => {
    const before = readCachedRemoteSnapshot();
    const canonical = { ...meal, items: failure === "missing-entry" ? [] : [{ ...entry, quantity: 180 }], entryDrafts: [],
      entryDraftReceipts: [{ requestId: DRAFT_REQUEST_ID, ownerUserId: OWNER, commandHash: "b".repeat(64), updatedAt: RECEIPT_VERSION }] };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ meal: canonical, meta: failure === "missing-version" ? {} : { updatedAt: RECEIPT_VERSION, mealUpdatedAt: RECEIPT_VERSION } })));
    const result = await mutateRemoteMealEntry("apply", entry.id, { requestId: DRAFT_REQUEST_ID, expectedRevision: RECEIPT_VERSION,
      input: { product, quantityInput: "100", mealType: entry.mealType, searchQuery: "" } }, BASE_VERSION, createRemoteProfileSaveScope(OWNER));
    expect(result.ok).toBe(false); expect(readCachedRemoteSnapshot()).toEqual(before);
  });
  it.each(["save", "discard", "apply"] as const)("refuses an old-owner %s command before transport", async (operation) => {
    const scope = createRemoteProfileSaveScope(OWNER);
    setCachedRemoteStateOwner(OTHER);
    const result = await mutateRemoteMealEntry(operation, entry.id, { requestId: DRAFT_REQUEST_ID, expectedRevision: RECEIPT_VERSION }, BASE_VERSION, scope);
    expect(result.ok).toBe(false); expect(fetchMock).toHaveBeenCalledOnce();
  });
  it.each([200, 401])("does not cache or refresh a late draft command for a replacement owner (%s)", async (status) => {
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    const pending = mutateRemoteMealEntry("discard", entry.id, { requestId: DRAFT_REQUEST_ID, expectedRevision: RECEIPT_VERSION }, BASE_VERSION, createRemoteProfileSaveScope(OWNER));
    setCachedRemoteStateOwner(OTHER);
    finish(new Response("{}", { status }));
    expect((await pending).ok).toBe(false); expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(readCachedRemoteSnapshot()).toBeNull();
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
