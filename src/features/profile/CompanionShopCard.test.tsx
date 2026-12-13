// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import authReducer, { setCredentials } from "@features/auth/authSlice";
import profileReducer, { setAssistantCustomization } from "./profileSlice";
import companionReducer, { hydrateCompanionState, normalizeCompanionState } from "@features/companion/model/store";
import { companionShopCatalog } from "../../companion";
import type { CompanionProgressReceipt } from "@shared/api/companion";
import { setCachedRemoteStateOwner, clearCachedRemoteState } from "@shared/lib/remoteStateCache";
import CompanionShopCard from "./CompanionShopCard";

const NEON_PREVIEW_SELECTOR = '[data-companion-preview="robot-neon"]';
const NEON_ITEM_ID = "robot-neon";
const LIVE_PREVIEW_ART_SELECTOR = '[data-companion-live-preview] [data-art]';
const CONFIRM_SELECTION_SELECTOR = "[data-companion-confirm]";
const ALERT_SELECTOR = '[role="alert"]';

const fixture = vi.hoisted(() => ({ language: "en", wide: false, queryError: false, fetching: false, refresh: vi.fn(), select: vi.fn(), media: new Set<() => void>() }));
vi.mock("@shared/api/companion", async (original) => ({ ...await original<typeof import("@shared/api/companion")>(), companionApi: { progress: vi.fn(), select: fixture.select } }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({ isError: fixture.queryError, isFetching: fixture.fetching, refetch: fixture.refresh }) }));
vi.mock("./useCompanionRenderModePreference", () => ({ useCompanionRenderModePreference: () => ({ value: "2d", mark3dRuntimeError: vi.fn() }) }));
vi.mock("@features/assistant-3d", () => ({ CompanionAvatar: ({ variant }: { variant: string }) => <span data-art={variant} />, Companion3DLoadingFallback: () => null }));

const OWNER = "studio-a";
const user = { id: OWNER, name: "QA", email: "studio@example.test", role: "USER" as const, age: 30, weight: 70, height: 175, gender: "male" as const, activity: "moderate" as const, goal: "maintain" as const };
const available = companionShopCatalog.filter((item) => item.available);
const freeIds = available.filter((item) => item.price === 0).map((item) => item.id);
const paid = available.find((item) => item.category === "animal" && item.price > 0)!;
const createStore = () => configureStore({ reducer: { auth: authReducer, profile: profileReducer, companion: companionReducer } });
let root: Root, container: HTMLDivElement, store: ReturnType<typeof createStore>;
const Route = () => { const location = useLocation(); return <output data-route>{location.pathname}{location.hash}{location.search}</output>; };
const credentials = (id = OWNER) => setCredentials({ user: { ...user, id }, syncMode: "remote-cloud", syncOutbox: store.getState().auth.syncOutbox });
const canonical = (id = OWNER, coins = 1000) => normalizeCompanionState({ serverUserId: id, serverRevision: 1, coins, ownedItemIds: freeIds, equippedItemIds: ["robot-classic"] });
const render = async () => act(async () => root.render(<Provider store={store}><MemoryRouter initialEntries={["/assistant/shop"]}><CompanionShopCard /><Route /></MemoryRouter></Provider>));
const element = <T extends HTMLElement = HTMLElement>(selector: string, parent: ParentNode = container) => { const node = parent.querySelector<T>(selector); if (!node) throw new Error(`Missing ${selector}`); return node; };
const previews = () => [...container.querySelectorAll<HTMLButtonElement>("[data-companion-preview]")];
const click = async (node: HTMLElement) => act(async () => node.click());
const button = (label: string) => element<HTMLButtonElement>(`button[aria-label="${label}"]`);
const filter = async (value: string) => {
  await act(async () => element('[role="combobox"]').dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
  await click(element(`[role="option"][data-value="${value}"]`, document));
};
const receipt = (itemId: string): CompanionProgressReceipt => {
  const item = available.find((entry) => entry.id === itemId)!;
  const current = store.getState().companion;
  return { userId: OWNER, companionKind: item.companionKind ?? null, revision: 2, awardedEvents: [], changed: true,
    companion: { ...current, serverRevision: 2, coins: current.coins - item.price, ownedItemIds: [...new Set([...current.ownedItemIds, itemId])], equippedItemIds: [itemId] }, meta: { updatedAt: "2026-11-17T14:00:00.000Z" } };
};
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("matchMedia", (query: string) => ({ get matches() { return query.includes("1200px") && fixture.wide; }, media: query,
    addEventListener: (_type: string, listener: () => void) => fixture.media.add(listener), removeEventListener: (_type: string, listener: () => void) => fixture.media.delete(listener),
    addListener: vi.fn(), removeListener: vi.fn() }));
  setCachedRemoteStateOwner(OWNER); clearCachedRemoteState();
  store = createStore(); store.dispatch(credentials()); store.dispatch(hydrateCompanionState(canonical()));
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.select.mockImplementation(async (_owner: string, itemId: string) => receipt(itemId));
  await render();
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  fixture.language = "en"; fixture.wide = false; fixture.queryError = false; fixture.fetching = false; fixture.media.clear();
  setCachedRemoteStateOwner(null); vi.clearAllMocks(); vi.unstubAllGlobals();
});

describe("bounded assistant studio", () => {
  it("keeps a legacy-only appearance named and unchanged until another look is confirmed", async () => {
    await act(async () => {
      store.dispatch(setAssistantCustomization({ companionKind: "dog", assistantAvatar: "dog" }));
      store.dispatch(hydrateCompanionState({ ...canonical(), equippedItemIds: [], serverRevision: 2 }));
    });
    expect(element("[data-companion-live-preview] h2").textContent).toBe("Dog");
    expect(element(LIVE_PREVIEW_ART_SELECTOR).getAttribute("data-art")).toBe("dog");
    expect(element<HTMLButtonElement>(CONFIRM_SELECTION_SELECTOR).disabled).toBe(true);
    expect(element(CONFIRM_SELECTION_SELECTOR).textContent).toBe("Active");
    expect(container.querySelector("[data-companion-preview-details]")).toBeNull();
    await click(element(NEON_PREVIEW_SELECTOR));
    expect(store.getState().profile.assistant.companionKind).toBe("dog");
    expect(store.getState().companion.coins).toBe(1000);
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it.each(["uk", "pl", "en"] as const)("shows the focused description and tag in %s without applying the preview", async (language) => {
    fixture.language = language;
    await render();
    const item = available.find((entry) => entry.id === NEON_ITEM_ID)!;
    const [description, tag] = language === "uk" ? [item.description.uk, item.tagLabel.uk]
      : language === "pl" ? [item.description.pl, item.tagLabel.pl] : [item.description.en, item.tagLabel.en];
    await click(element(NEON_PREVIEW_SELECTOR));
    const details = element("[data-companion-preview-details]");
    expect(details.textContent).toContain(description);
    expect(details.textContent).toContain(tag);
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("keeps every available look reachable across bounded pages without mutations", async () => {
    expect(previews()).toHaveLength(6);
    const seen = new Set<string>();
    do {
      previews().forEach((tile) => seen.add(tile.dataset.companionPreview!));
      const next = button("Next page");
      if (next.disabled) break;
      await click(next);
    } while (seen.size <= available.length);
    expect(seen).toEqual(new Set(available.map((item) => item.id)));
    expect(previews().length).toBeLessThanOrEqual(6);
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("resets filtered pagination and keeps an explicit preview independent of its page", async () => {
    await click(element(NEON_PREVIEW_SELECTOR));
    await click(button("Next page"));
    expect(element(LIVE_PREVIEW_ART_SELECTOR).getAttribute("data-art")).toBe("robot_neon");
    await filter("minimal");
    expect(button("Previous page").disabled).toBe(true);
    expect(previews().length).toBeLessThanOrEqual(6);
    expect(element(LIVE_PREVIEW_ART_SELECTOR).getAttribute("data-art")).toBe("robot_neon");
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("uses native named buttons and changes appearance only on explicit server confirmation", async () => {
    const tile = element<HTMLButtonElement>(NEON_PREVIEW_SELECTOR);
    expect(tile.tagName).toBe("BUTTON");
    expect(tile.getAttribute("aria-label")).toContain("Neon");
    await click(tile);
    expect(document.activeElement).toBe(container.querySelector('[data-companion-live-preview] h2'));
    expect(tile.getAttribute("aria-pressed")).toBe("true");
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
    expect(fixture.select).not.toHaveBeenCalled();
    let resolve!: (value: CompanionProgressReceipt) => void;
    fixture.select.mockReturnValueOnce(new Promise<CompanionProgressReceipt>((done) => { resolve = done; }));
    const confirm = element<HTMLButtonElement>(CONFIRM_SELECTION_SELECTOR);
    await act(async () => { confirm.click(); confirm.click(); });
    expect(fixture.select).toHaveBeenCalledTimes(1);
    expect(fixture.select).toHaveBeenCalledWith(OWNER, NEON_ITEM_ID);
    expect(confirm.disabled).toBe(true);
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
    await act(async () => resolve(receipt(NEON_ITEM_ID)));
    expect(store.getState().profile.assistant.companionKind).toBe("robot_neon");
    expect(element(CONFIRM_SELECTION_SELECTOR).textContent).toBe("Active");
  });

  it("shows the exact paid coin price and deducts it only from the confirmed receipt", async () => {
    await filter("animal"); await click(element(`[data-companion-preview="${paid.id}"]`));
    expect(element(CONFIRM_SELECTION_SELECTOR).textContent).toBe(`Buy and apply · ${paid.price} coins`);
    expect(store.getState().companion.coins).toBe(1000);
    await click(element(CONFIRM_SELECTION_SELECTOR));
    expect(store.getState().companion.coins).toBe(1000 - paid.price);
    expect(store.getState().companion.equippedItemIds).toEqual([paid.id]);
  });

  it("refuses locked selections and keeps prior appearance on error with a real retry", async () => {
    await act(async () => store.dispatch(hydrateCompanionState({ ...canonical(), coins: 0, serverRevision: 2 })));
    await filter("animal"); await click(element(`[data-companion-preview="${paid.id}"]`));
    expect(element<HTMLButtonElement>(CONFIRM_SELECTION_SELECTOR).disabled).toBe(true);
    expect(fixture.select).not.toHaveBeenCalled();
    await filter("robot"); await click(element(NEON_PREVIEW_SELECTOR));
    fixture.select.mockRejectedValueOnce(new Error("Technical storage detail"));
    await click(element(CONFIRM_SELECTION_SELECTOR));
    expect(element(ALERT_SELECTOR).textContent).toContain("Could not apply");
    expect(container.textContent).not.toContain("Technical storage detail");
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
    await click(element(CONFIRM_SELECTION_SELECTOR));
    expect(store.getState().profile.assistant.companionKind).toBe("robot_neon");
    expect(container.querySelector(ALERT_SELECTOR)).toBeNull();
  });

  it("does not apply an unsaved preview when opening chat or following existing settings", async () => {
    await click(element(NEON_PREVIEW_SELECTOR));
    const settings = element<HTMLAnchorElement>('a[href="/profile#assistant"]');
    expect(settings.textContent).toContain("Name and style");
    const chat = [...container.querySelectorAll("button")].find((node) => node.textContent === "Chat with current assistant")!;
    await click(chat);
    expect(element("[data-route]").textContent).toBe("/coach?section=chat");
    expect(fixture.select).not.toHaveBeenCalled();
    expect(store.getState().profile.assistant.companionKind).toBe("robot");
  });

  it("clears preview intent when the account owner changes", async () => {
    await click(element(NEON_PREVIEW_SELECTOR));
    await act(async () => { store.dispatch(credentials("studio-b")); store.dispatch(hydrateCompanionState(canonical("studio-b"))); });
    expect(element(LIVE_PREVIEW_ART_SELECTOR).getAttribute("data-art")).toBe("robot");
    expect(element(NEON_PREVIEW_SELECTOR).getAttribute("aria-pressed")).toBe("false");
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("does not present another owner's balance or allow an unconfirmed account selection", async () => {
    await act(async () => store.dispatch(credentials("studio-b")));
    await click(element(NEON_PREVIEW_SELECTOR));
    expect(element<HTMLButtonElement>(CONFIRM_SELECTION_SELECTOR).disabled).toBe(true);
    expect(container.textContent).not.toContain("Coins: 1000");
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("distinguishes failed collection loading from an unsuccessful apply", async () => {
    fixture.queryError = true; await render();
    expect(element(ALERT_SELECTOR).textContent).toContain("Could not load the collection");
    await click(button("Refresh collection"));
    expect(fixture.refresh).toHaveBeenCalledOnce();
    expect(fixture.select).not.toHaveBeenCalled();
  });

  it("keeps wider pages bounded and only renders tool destinations after opening details", async () => {
    await act(async () => { fixture.wide = true; fixture.media.forEach((listener) => listener()); });
    expect(previews()).toHaveLength(12);
    expect(container.querySelector("[data-companion-shop-tool-rail]")).toBeNull();
    const details = element<HTMLDetailsElement>("details");
    await act(async () => { details.open = true; details.dispatchEvent(new Event("toggle")); });
    expect(container.querySelectorAll("[data-companion-shop-tool-rail] a").length).toBeGreaterThan(5);
    expect(fixture.select).not.toHaveBeenCalled();
  });
});
