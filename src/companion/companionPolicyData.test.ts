import { describe, expect, it } from "vitest";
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
  it("keeps displayed prices and slots identical to server-owned decisions", () => {
    expect(policy.catalog).toEqual(companionShopCatalog.map(({ id, price, slot, companionKind, available }) => ({ id, price, slot, companionKind, available })));
  });
  it("preserves existing reward amounts and achievement metadata", () => {
    for (const reward of policy.rewards) expect(reward).toEqual(getCompanionReward(reward.event));
    for (const achievement of policy.achievements) expect(achievement).toEqual(getCompanionAchievementById(achievement.id));
  });
});
