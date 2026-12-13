import { describe, expect, it } from "vitest";
import { createInitialCompanionState } from "../progression/companionProgression";
import {
  canPurchaseCompanionItem,
  getEquippedCompanionItems,
  getOwnedCompanionItems,
  hasCompanionItem,
  isCompanionItemEquipped,
} from "./companionInventory";

const CREATED_AT = "2026-06-09T10:00:00.000Z";
const DRAGON_ITEM_ID = "dragon-premium";
const CAPYBARA_ITEM_ID = "capybara-season";
const LEGACY_ITEM_ID = "legacy-item";

describe("companionInventory read models", () => {
  it.each([[300, true], [20, false], [-1, false], [Number.NaN, false]])(
    "previews affordability with %s coins without changing inventory",
    (coins, affordable) => {
      const state = {
        ...createInitialCompanionState(CREATED_AT),
        coins,
      };
      const before = structuredClone(state);
      expect(canPurchaseCompanionItem(state, DRAGON_ITEM_ID)).toBe(affordable);
      expect(state).toEqual(before);
    }
  );

  it("does not offer an already owned, unavailable or unknown item for purchase", () => {
    const state = {
      ...createInitialCompanionState(CREATED_AT),
      coins: 1000,
      ownedItemIds: [DRAGON_ITEM_ID],
    };
    expect(canPurchaseCompanionItem(state, DRAGON_ITEM_ID)).toBe(false);
    expect(canPurchaseCompanionItem(state, "water-bottle")).toBe(false);
    expect(canPurchaseCompanionItem(state, "unknown-item")).toBe(false);
  });

  it("reads confirmed ownership and equipment without granting either", () => {
    const state = {
      ...createInitialCompanionState(CREATED_AT),
      coins: 40,
      ownedItemIds: [DRAGON_ITEM_ID, CAPYBARA_ITEM_ID],
      equippedItemIds: [CAPYBARA_ITEM_ID],
    };
    const before = structuredClone(state);
    expect(hasCompanionItem(state, DRAGON_ITEM_ID)).toBe(true);
    expect(isCompanionItemEquipped(state, CAPYBARA_ITEM_ID)).toBe(true);
    expect(isCompanionItemEquipped(state, DRAGON_ITEM_ID)).toBe(false);
    expect(getOwnedCompanionItems(state).map((item) => item.id)).toEqual(
      expect.arrayContaining([DRAGON_ITEM_ID, CAPYBARA_ITEM_ID])
    );
    expect(getEquippedCompanionItems(state)).toEqual([
      expect.objectContaining({ id: CAPYBARA_ITEM_ID }),
    ]);
    expect(state).toEqual(before);
  });

  it("ignores unknown catalog IDs in display results without deleting stored inventory", () => {
    const state = {
      ...createInitialCompanionState(CREATED_AT),
      ownedItemIds: [LEGACY_ITEM_ID],
      equippedItemIds: [LEGACY_ITEM_ID],
    };
    expect(getOwnedCompanionItems(state)).toEqual([]);
    expect(getEquippedCompanionItems(state)).toEqual([]);
    expect(state.ownedItemIds).toEqual([LEGACY_ITEM_ID]);
    expect(state.equippedItemIds).toEqual([LEGACY_ITEM_ID]);
  });
});
