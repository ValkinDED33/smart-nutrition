import {
  companionShopCatalog,
  getCompanionCatalogItemById,
} from "../catalog/companionCatalog";
import type { CompanionCatalogItem, CompanionState } from "../types";

const normalizeCoins = (coins: number) =>
  Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;

export const hasCompanionItem = (state: CompanionState, itemId: string) =>
  state.ownedItemIds.includes(itemId);

export const isCompanionItemEquipped = (
  state: CompanionState,
  itemId: string
) => state.equippedItemIds.includes(itemId);

export const canPurchaseCompanionItem = (
  state: CompanionState,
  item: CompanionCatalogItem | string
) => {
  const catalogItem =
    typeof item === "string" ? getCompanionCatalogItemById(item) : item;

  if (!catalogItem || !catalogItem.available || hasCompanionItem(state, catalogItem.id)) {
    return false;
  }

  return normalizeCoins(state.coins) >= catalogItem.price;
};

export const getEquippedCompanionItems = (state: CompanionState) =>
  state.equippedItemIds
    .map((itemId) => getCompanionCatalogItemById(itemId))
    .filter((item): item is CompanionCatalogItem => item !== null);

export const getOwnedCompanionItems = (state: CompanionState) =>
  companionShopCatalog.filter((item) => hasCompanionItem(state, item.id));
