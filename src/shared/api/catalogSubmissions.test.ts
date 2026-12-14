import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findCatalogDuplicateCandidates, listOwnCatalogSubmissions, submitCatalogSubmission } from "./platform";
import { captureRemoteStateOwner, setCachedRemoteStateOwner } from "../lib/remoteStateCache";
import type { CatalogProductItem } from "../types/platform";
import { createEmptyNutrients } from "@domain/meal/nutrients";

const fixture = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./authRemote", async (original) => ({ ...await original<typeof import("./authRemote")>(), requestRemote: fixture.request }));
const OWNER = "catalog-api-owner";
const OTHER = "catalog-api-other";
const UNAVAILABLE = "REMOTE_API_UNAVAILABLE";
const payload = { requestId: "catalog-api-submit", name: "Catalog oats", calories: 100, protein: 4, fat: 2, carbs: 16.5 };
const item = (changes: Partial<CatalogProductItem> = {}): CatalogProductItem => ({ id: "catalog-api-product", ownerUserId: OWNER, name: payload.name,
  source: "Manual", unit: "g", nutrients: { ...createEmptyNutrients(), calories: 100, protein: 4, fat: 2, carbs: 16.5 }, status: "pending", version: 1,
  createdAt: "2026-12-14T12:00:00.000Z", updatedAt: "2026-12-14T12:00:00.000Z", approvedAt: null, approvedByUserId: null, rejectionReason: null, ...changes });
beforeEach(() => { vi.resetAllMocks(); setCachedRemoteStateOwner(OWNER); });
afterEach(() => setCachedRemoteStateOwner(null));

describe("catalog form transport remains in its captured owner session", () => {
  it("uses the existing scoped transport, owner query/body, no-store and no automatic write replay", async () => {
    fixture.request.mockResolvedValue({ data: { viewerUserId: OWNER, acknowledgedRequestId: payload.requestId, item: item(), possibleDuplicates: [] } });
    await submitCatalogSubmission(payload, captureRemoteStateOwner());
    const [path, init, options] = fixture.request.mock.calls[0]!;
    expect(path).toContain(`expectedUserId=${OWNER}`); expect(init.cache).toBe("no-store"); expect(options.allowRefresh).toBe(false);
    expect(options.scope.expectedUserId).toBe(OWNER); expect(options.requireAuth).toBe(true);
    expect(JSON.parse(init.body)).toMatchObject({ ...payload, expectedUserId: OWNER });
  });
  it.each(["other-account", "same-account-relogin"])("rejects obsolete read/write callbacks before transport after %s", async (transition) => {
    const owner = captureRemoteStateOwner(); setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === "other-account" ? OTHER : OWNER);
    await expect(submitCatalogSubmission(payload, owner)).rejects.toMatchObject({ code: UNAVAILABLE });
    await expect(listOwnCatalogSubmissions(owner)).rejects.toMatchObject({ code: UNAVAILABLE });
    await expect(findCatalogDuplicateCandidates({ name: payload.name }, owner)).rejects.toMatchObject({ code: UNAVAILABLE });
    expect(fixture.request).not.toHaveBeenCalled();
  });
  it.each(["own", "duplicates"])("passes read cancellation and owner binding through %s", async (kind) => {
    fixture.request.mockResolvedValue({ data: { viewerUserId: OWNER, items: [] } });
    const controller = new AbortController(), owner = captureRemoteStateOwner();
    if (kind === "own") await listOwnCatalogSubmissions(owner, controller.signal);
    else await findCatalogDuplicateCandidates({ name: payload.name }, owner, controller.signal);
    const [path, init, options] = fixture.request.mock.calls[0]!;
    expect(path).toContain(`expectedUserId=${OWNER}`); expect(init.signal).toBe(controller.signal); expect(options.scope.expectedUserId).toBe(OWNER);
  });
  it.each(["wrong-viewer", "wrong-owner", "missing-item", "wrong-product", "invalid-nutrients", "wrong-request", "missing-request"])("rejects a malformed/mismatched submission receipt: %s", async (kind) => {
    const data = { viewerUserId: OWNER, acknowledgedRequestId: payload.requestId, item: item() as CatalogProductItem | null, possibleDuplicates: [] };
    if (kind === "wrong-viewer") data.viewerUserId = OTHER;
    if (kind === "wrong-owner") data.item!.ownerUserId = OTHER;
    if (kind === "missing-item") data.item = null;
    if (kind === "wrong-product") data.item!.name = "Another product";
    if (kind === "invalid-nutrients") data.item!.nutrients.calories = NaN;
    if (kind === "wrong-request") data.acknowledgedRequestId = "another-request";
    if (kind === "missing-request") data.acknowledgedRequestId = "";
    fixture.request.mockResolvedValue({ data });
    await expect(submitCatalogSubmission(payload, captureRemoteStateOwner())).rejects.toMatchObject({ code: UNAVAILABLE });
  });
  it.each([undefined, "", "x".repeat(201), "bad\nrequest"])("does not invent a request identity for malformed commands: %j", async (requestId) => {
    await expect(submitCatalogSubmission({ ...payload, requestId }, captureRemoteStateOwner())).rejects.toMatchObject({ code: UNAVAILABLE });
    expect(fixture.request).not.toHaveBeenCalled();
  });
  it("retries the same command identity after a lost response", async () => {
    fixture.request.mockRejectedValueOnce(new Error("Synthetic lost acknowledgment"))
      .mockResolvedValueOnce({ data: { viewerUserId: OWNER, acknowledgedRequestId: payload.requestId, item: item(), possibleDuplicates: [] } });
    const owner = captureRemoteStateOwner(); await expect(submitCatalogSubmission(payload, owner)).rejects.toThrow();
    expect((await submitCatalogSubmission(payload, owner)).acknowledgedRequestId).toBe(payload.requestId);
    expect(fixture.request.mock.calls[0]![1].body).toBe(fixture.request.mock.calls[1]![1].body);
  });
  it("rejects another owner's private own-submission list", async () => {
    fixture.request.mockResolvedValue({ data: { viewerUserId: OWNER, items: [item({ ownerUserId: OTHER })] } });
    await expect(listOwnCatalogSubmissions(captureRemoteStateOwner())).rejects.toMatchObject({ code: UNAVAILABLE });
  });
  it("rejects private duplicate candidates but allows approved shared products", async () => {
    const owner = captureRemoteStateOwner();
    fixture.request.mockResolvedValueOnce({ data: { viewerUserId: OWNER, items: [item({ ownerUserId: OTHER })] } });
    await expect(findCatalogDuplicateCandidates({ name: payload.name }, owner)).rejects.toMatchObject({ code: UNAVAILABLE });
    const shared = item({ ownerUserId: OTHER, status: "approved" });
    fixture.request.mockResolvedValueOnce({ data: { viewerUserId: OWNER, items: [shared] } });
    expect(await findCatalogDuplicateCandidates({ name: payload.name }, owner)).toEqual([shared]);
  });
  it("rejects a late response even when the underlying transport mock cannot enforce scope", async () => {
    const owner = captureRemoteStateOwner();
    fixture.request.mockImplementation(async () => { setCachedRemoteStateOwner(OTHER); return { data: { viewerUserId: OWNER, items: [item()] } }; });
    await expect(listOwnCatalogSubmissions(owner)).rejects.toMatchObject({ code: UNAVAILABLE });
  });
  it("does not turn a failed request into an empty list or a fake submission", async () => {
    fixture.request.mockRejectedValue(new Error("Synthetic catalog outage"));
    await expect(listOwnCatalogSubmissions(captureRemoteStateOwner())).rejects.toThrow();
    expect(fixture.request).toHaveBeenCalledOnce();
  });
});
