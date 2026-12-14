import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { catalogRecipesApi } from "./platform";
import { captureRemoteStateOwner, setCachedRemoteStateOwner } from "../lib/remoteStateCache";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import { normalizeCatalogRecipeContent, type CatalogRecipeItem, type CatalogRecipeCommand } from "../../../contracts/catalogRecipe.mjs";

const fixture = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("./authRemote", async (original) => ({ ...await original<typeof import("./authRemote")>(), requestRemote: fixture.request }));
const OWNER = "publication-api-owner";
const UNAVAILABLE = "REMOTE_API_UNAVAILABLE";
const id = `shared-recipe-${"a".repeat(64)}`;
const content = () => ({ title: "Recipe", description: "", mealType: "lunch" as const, steps: ["Cook."],
  items: [{ product: { id: "oats", name: "Oats", source: "Manual" as const, unit: "g" as const, nutrients: createEmptyNutrients() }, quantity: 137 }] });
const item = (): CatalogRecipeItem => ({ id, ownerUserId: OWNER, version: 1, updatedAt: "2026-12-14T10:00:00.000Z", status: "pending",
  sourceTemplateId: "private-template", reason: null, hasPublishedVersion: false, content: content() });
const command = (): CatalogRecipeCommand => ({ operation: "submit", sourceTemplateId: "private-template", content: content(), requestId: "stable-publication", expectedVersion: null });
beforeEach(() => { vi.resetAllMocks(); setCachedRemoteStateOwner(OWNER); });
afterEach(() => setCachedRemoteStateOwner(null));

describe("recipe client accepts only owner-bound canonical publication receipts", () => {
  it("keeps the existing scoped transport, frozen identity and no automatic write replay", async () => {
    fixture.request.mockResolvedValue({ data: { viewerUserId: OWNER, acknowledgedRequestId: command().requestId, item: item() } });
    await catalogRecipesApi.mutate(captureRemoteStateOwner(), command());
    const [path, init, options] = fixture.request.mock.calls[0]!;
    expect(path).toContain(`expectedUserId=${OWNER}`); expect(options.allowRefresh).toBe(false); expect(options.requireAuth).toBe(true);
    expect(JSON.parse(init.body)).toMatchObject({ expectedUserId: OWNER, requestId: command().requestId, expectedVersion: null });
    expect(options.scope.expectedUserId).toBe(OWNER);
  });
  it.each(["wrong-viewer", "wrong-request", "wrong-source", "wrong-owner", "missing-item"])("rejects a forged or incomplete receipt: %s", async (failure) => {
    const payload = { viewerUserId: OWNER, acknowledgedRequestId: command().requestId, item: item() as CatalogRecipeItem | null };
    if (failure === "wrong-viewer") payload.viewerUserId = "other-viewer";
    if (failure === "wrong-request") payload.acknowledgedRequestId = "other-request";
    if (failure === "wrong-source") payload.item!.sourceTemplateId = "other-source";
    if (failure === "wrong-owner") payload.item!.ownerUserId = "other-owner";
    if (failure === "missing-item") payload.item = null;
    fixture.request.mockResolvedValue({ data: payload });
    await expect(catalogRecipesApi.mutate(captureRemoteStateOwner(), command())).rejects.toMatchObject({ code: UNAVAILABLE });
  });
  it.each(["other-account", "same-account-relogin"])("blocks obsolete calls before transport after %s", async (transition) => {
    const owner = captureRemoteStateOwner(); setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === "other-account" ? "next-viewer" : OWNER);
    await expect(catalogRecipesApi.mutate(owner, command())).rejects.toMatchObject({ code: UNAVAILABLE }); expect(fixture.request).not.toHaveBeenCalled();
  });
  it("rejects private pending entries in a public response", async () => {
    fixture.request.mockResolvedValue({ data: { viewerUserId: OWNER, items: [item()], nextCursor: null } });
    await expect(catalogRecipesApi.list("public", captureRemoteStateOwner())).rejects.toMatchObject({ code: UNAVAILABLE });
  });
  it("does not turn unsupported routes into an empty catalog or a fake submission", async () => {
    fixture.request.mockRejectedValue(new Error("Missing route"));
    await expect(catalogRecipesApi.list("public", captureRemoteStateOwner())).rejects.toThrow();
    expect(fixture.request).toHaveBeenCalledOnce();
  });
  it.each([0, -1, Infinity, NaN, 100001])("refuses an invalid ingredient quantity: %s", (quantity) => {
    const value = content(); value.items[0]!.quantity = quantity; expect(normalizeCatalogRecipeContent(value)).toBeNull();
  });
  it("strips arbitrary fields and raw media before a recipe becomes a food snapshot", () => {
    const value = content(); const product = value.items[0]!.product;
    const safe = normalizeCatalogRecipeContent({ ...value, health: { private: true }, items: [{ quantity: 137, product: { ...product, imageUrl: "data:image/png;base64,private", profile: "private" } }] });
    expect(safe).toEqual(value); expect(JSON.stringify(safe)).not.toContain("private");
  });
});
