import { describe, expect, expectTypeOf, it } from "vitest";
import {
  assistantCompanionKinds,
  catalogCompanionKinds,
  legacyCompanionKinds,
  isAssistantCompanionKind,
  isCatalogCompanionKind,
  type CatalogCompanionKind,
  type LegacyCompanionKind,
} from "../../contracts/assistantCompanionKinds.mjs";
import { normalizeOnboardingDraftAnswers } from "../../contracts/onboardingDraft.mjs";
import { readFileSync } from "node:fs";
import { companionShopCatalog } from "./catalog/companionCatalog";
import { getCompanionReward } from "./rewards/companionRewards";
import { getCompanionAchievementById } from "./achievements/companionAchievements";
import type { CompanionCatalogItem, CompanionReward, CompanionAchievement } from "./types";
const policy = JSON.parse(readFileSync("server/services/companionPolicyData.json", "utf8")) as {
  catalog: Array<Pick<CompanionCatalogItem, "id" | "price" | "slot" | "companionKind" | "available">>;
  rewards: CompanionReward[];
  achievements: CompanionAchievement[];
};

describe("server companion policy metadata", () => {
  it("keeps every current kind in both catalogs and legacy-only kinds out of new offers", () => {
    const displayedKinds = companionShopCatalog.filter((item) => item.slot === "companion").map((item) => item.companionKind);
    const serverKinds = policy.catalog.filter((item) => item.slot === "companion").map((item) => item.companionKind);
    expect(new Set(displayedKinds)).toEqual(new Set(catalogCompanionKinds));
    expect(new Set(serverKinds)).toEqual(new Set(catalogCompanionKinds));
    expect(displayedKinds.every(isCatalogCompanionKind)).toBe(true);
    expect(serverKinds.every(isCatalogCompanionKind)).toBe(true);
    expect(legacyCompanionKinds).toEqual(["dog"]);
    expect(legacyCompanionKinds.every((kind) => !isCatalogCompanionKind(kind))).toBe(true);
    expectTypeOf<NonNullable<CompanionCatalogItem["companionKind"]>>().toEqualTypeOf<CatalogCompanionKind>();
    expectTypeOf<Extract<CatalogCompanionKind, LegacyCompanionKind>>().toBeNever();
  });

  it("keeps the derived allowlists immutable and disjoint", () => {
    expect(new Set(assistantCompanionKinds).size).toBe(catalogCompanionKinds.length + legacyCompanionKinds.length);
    for (const kinds of [assistantCompanionKinds, catalogCompanionKinds, legacyCompanionKinds]) {
      expect(Object.isFrozen(kinds)).toBe(true);
      expect(Reflect.set(kinds, "0", "unknown-kind")).toBe(false);
    }
  });

  it.each(assistantCompanionKinds)("accepts %s in saved onboarding without granting a purchase", (kind) => {
    expect(isAssistantCompanionKind(kind)).toBe(true);
    expect(normalizeOnboardingDraftAnswers({ assistantAvatar: kind })).toEqual({ assistantAvatar: kind });
  });

  it.each([undefined, null, "", "unknown-kind", "constructor", "__proto__", "toString", "ROBOT", 0, {}, ["robot"]])(
    "rejects non-contract identity %j",
    (value) => {
      expect(isAssistantCompanionKind(value)).toBe(false);
      expect(isCatalogCompanionKind(value)).toBe(false);
      expect(normalizeOnboardingDraftAnswers({ assistantAvatar: value })).toEqual({});
    }
  );

  it("keeps displayed prices and slots identical to server-owned decisions", () => {
    expect(policy.catalog).toEqual(companionShopCatalog.map(({ id, price, slot, companionKind, available }) => ({ id, price, slot, companionKind, available })));
  });
  it("preserves existing reward amounts and achievement metadata", () => {
    for (const reward of policy.rewards) expect(reward).toEqual(getCompanionReward(reward.event));
    for (const achievement of policy.achievements) expect(achievement).toEqual(getCompanionAchievementById(achievement.id));
  });
});
