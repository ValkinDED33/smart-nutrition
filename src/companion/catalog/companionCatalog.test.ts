import { describe, expect, it } from "vitest";
import {
  companionShopCatalog,
  getCompanionCatalogItemById,
  getCompanionKindLabel,
} from "./companionCatalog";

const DRAGON_ITEM_ID = "dragon-premium";
const CAPYBARA_ITEM_ID = "capybara-season";
const ROBOT_ITEM_ID = "robot-classic";
const UNKNOWN_KIND = "unknown-kind";

describe("companionCatalog", () => {
  it("defines a stable shop catalog outside React", () => {
    expect(companionShopCatalog.length).toBeGreaterThan(0);
    expect(companionShopCatalog.map((item) => item.id)).toContain(DRAGON_ITEM_ID);
  });

  it("returns catalog items by id", () => {
    expect(getCompanionCatalogItemById(DRAGON_ITEM_ID)).toMatchObject({
      id: DRAGON_ITEM_ID,
      category: "fantasy",
      price: 260,
      rarity: "legendary",
      companionKind: "dragon",
      available: true,
    });
  });

  it("keeps base robot customization free and cosmetic", () => {
    expect(getCompanionCatalogItemById(ROBOT_ITEM_ID)).toMatchObject({
      id: ROBOT_ITEM_ID,
      category: "robot",
      price: 0,
      rarity: "common",
      companionKind: "robot",
      available: true,
    });
  });

  it("keeps the default assistant look free and collection looks paid", () => {
    const freeBaseLooks = companionShopCatalog.filter(
      (item) => item.available && item.category === "robot"
    );
    const collectibleLooks = companionShopCatalog.filter(
      (item) =>
        item.available &&
        ["animal", "fantasy", "nature", "seasonal"].includes(item.category)
    );

    expect(freeBaseLooks.length).toBeGreaterThanOrEqual(2);
    expect(freeBaseLooks.every((item) => item.price === 0)).toBe(true);
    expect(collectibleLooks.length).toBeGreaterThanOrEqual(12);
    expect(collectibleLooks.every((item) => item.price > 0)).toBe(true);
  });

  it("keeps free robot looks wired to real assistant variants", () => {
    const freeRobotKinds = companionShopCatalog
      .filter((item) => item.available && item.category === "robot" && item.price === 0)
      .map((item) => item.companionKind);

    expect(freeRobotKinds).toEqual(
      expect.arrayContaining([
        "robot",
        "robot_minimal",
        "robot_neon",
        "robot_nature",
        "robot_solar",
        "human",
      ])
    );
    expect(freeRobotKinds.every(Boolean)).toBe(true);
  });

  it("keeps localized display copy in the catalog", () => {
    const item = getCompanionCatalogItemById(CAPYBARA_ITEM_ID);

    expect(item?.title.uk).toBe("Спокій капібари");
    expect(item?.title.pl).toBe("Spokój kapibary");
    expect(item?.title.en).toBe("Capybara calm");
  });

  it.each(companionShopCatalog.filter((item) => item.companionKind))(
    "uses the canonical localized title for $companionKind",
    (item) => {
      expect(getCompanionKindLabel(item.companionKind!, "uk")).toBe(item.title.uk);
      expect(getCompanionKindLabel(item.companionKind!, "pl")).toBe(item.title.pl);
      expect(getCompanionKindLabel(item.companionKind!, "en")).toBe(item.title.en);
    }
  );

  it("keeps the legacy dog identity readable without granting a catalog item", () => {
    const before = companionShopCatalog.map((item) => ({ ...item }));
    expect(getCompanionKindLabel("dog", "uk")).toBe("Собака");
    expect(getCompanionKindLabel("dog", "pl")).toBe("Pies");
    expect(getCompanionKindLabel("dog", "en")).toBe("Dog");
    expect(companionShopCatalog).toEqual(before);
    expect(companionShopCatalog.map((item) => item.companionKind)).not.toContain("dog");
  });

  it("uses a neutral label instead of another character for unknown future kinds", () => {
    expect(getCompanionKindLabel(UNKNOWN_KIND, "uk")).toBe("AI-помічник");
    expect(getCompanionKindLabel(UNKNOWN_KIND, "pl")).toBe("Asystent AI");
    expect(getCompanionKindLabel(UNKNOWN_KIND, "en")).toBe("AI assistant");
  });
});
