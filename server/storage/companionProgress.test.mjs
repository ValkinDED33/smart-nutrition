import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeCompanionState } from "../lib/domain.mjs";
import { companionCatalog, collectCompanionClaims, projectCompanionAppearance } from "../services/companionProgressPolicy.mjs";
import { createSqliteCompanionProgress } from "./companionProgressSqlite.mjs";

const databases = [];
afterEach(() => { for (const database of databases.splice(0)) database.close(); });
const today = new Date().toISOString().slice(0, 10);
const setup = () => {
  const database = new DatabaseSync(":memory:");
  databases.push(database);
  database.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); CREATE TABLE qa_sources(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, source_json TEXT NOT NULL)");
  const setSource = (id, patch = {}) => {
    database.prepare("INSERT INTO users(id) VALUES (?) ON CONFLICT(id) DO NOTHING").run(id);
    database.prepare("INSERT INTO qa_sources(user_id,source_json) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET source_json=excluded.source_json").run(id, JSON.stringify({
      user: { id, emailVerified: false, age: 0, height: 0, weight: 0 },
      snapshot: {}, sessions: [], legacyCompanion: null, ...patch,
    }));
  };
  const create = () => createSqliteCompanionProgress(database, { readSource: (id) => {
    const row = database.prepare("SELECT source_json FROM qa_sources WHERE user_id=?").get(id);
    return row ? JSON.parse(row.source_json) : null;
  } });
  return { database, setSource, create };
};

describe("canonical companion progress", () => {
  it("preserves a legacy-only dog through migration and reread without minting inventory or charging coins", () => {
    const { setSource, create } = setup();
    const legacy = normalizeCompanionState({ coins: 9, xp: 25 });
    const profile = { assistant: { companionKind: "dog", assistantAvatar: "dog" } };
    setSource("legacy-dog", { legacyCompanion: legacy, snapshot: { companion: legacy, profile } });
    const progress = create();
    const first = progress.reconcile("legacy-dog");
    expect(first).toMatchObject({ appearanceKind: "dog", state: legacy, awardedEvents: [] });
    expect(projectCompanionAppearance(profile, progress.find("legacy-dog"))).toEqual(profile);
    expect(create().reconcile("legacy-dog")).toMatchObject({ appearanceKind: "dog", state: legacy, awardedEvents: [] });
    expect(() => progress.select("legacy-dog", "dog")).toThrow();
    expect(progress.find("legacy-dog").state).toEqual(legacy);
    expect(companionCatalog.some((item) => item.companionKind === "dog")).toBe(false);
  });

  it("does not grant legacy-only appearance access through a new profile selection", () => {
    const profile = { assistant: { companionKind: "dog", assistantAvatar: "dog" } };
    expect(projectCompanionAppearance(profile, null).assistant).toMatchObject({ companionKind: "robot", assistantAvatar: "robot" });
    const { setSource, create } = setup();
    setSource("new-dog", { snapshot: { profile } });
    const progress = create();
    expect(() => progress.select("new-dog", "dog")).toThrow();
    expect(progress.find("new-dog")).toBeNull();
  });

  it("imports existing balance, items and appearance once without regranting historical actions", () => {
    const { setSource, create } = setup();
    const legacy = normalizeCompanionState({ xp: 123, coins: 500, ownedItemIds: ["robot-neon"], equippedItemIds: ["robot-neon"] });
    const source = { legacyCompanion: legacy, snapshot: { companion: legacy,
      profile: { assistant: { companionKind: "robot_neon" } }, meal: { items: [{ id: "old-meal", quantity: 100, eatenAt: today }] } } };
    setSource("A", source);
    const progress = create();
    expect(progress.reconcile("A")).toMatchObject({ state: legacy, awardedEvents: [], appearanceKind: null });
    expect(projectCompanionAppearance(source.snapshot.profile, progress.find("A")).assistant.companionKind).toBe("robot_neon");
    setSource("A", { ...source, legacyCompanion: { ...legacy, coins: 999999 } });
    expect(create().reconcile("A").state).toEqual(legacy);
    expect(progress.exportForUser("A").receipts.filter((row) => row.event_type === "meal_added")).toEqual([expect.objectContaining({ granted: 0 })]);
  });

  it("rewards only saved facts, once per calendar day, across retry, deletion and restart", () => {
    const { setSource, create } = setup();
    setSource("A");
    const progress = create();
    expect(progress.reconcile("A").state.coins).toBe(0);
    const meal = { items: [{ id: "new-meal", quantity: 100, eatenAt: today }] };
    setSource("A", { snapshot: { meal } });
    expect(progress.reconcile("A")).toMatchObject({ state: { xp: 10, coins: 2 }, awardedEvents: ["meal_added"] });
    setSource("A", { snapshot: { meal: { items: [...meal.items, { ...meal.items[0], id: "second-meal" }] } } });
    expect(progress.reconcile("A")).toMatchObject({ state: { xp: 10, coins: 2 }, awardedEvents: [] });
    setSource("A");
    progress.reconcile("A");
    setSource("A", { snapshot: { meal } });
    expect(create().reconcile("A")).toMatchObject({ state: { xp: 10, coins: 2 }, awardedEvents: [] });
  });

  it("checks server prices and ownership and does not charge for equipping again", () => {
    const { setSource, create } = setup();
    const item = companionCatalog.find((entry) => entry.available && entry.price > 0);
    setSource("A", { legacyCompanion: {}, snapshot: { companion: { coins: item.price + 9 } } });
    const progress = create();
    expect(progress.select("A", item.id).state).toMatchObject({ coins: 9, ownedItemIds: [item.id], equippedItemIds: [item.id] });
    expect(progress.select("A", item.id).state.coins).toBe(9);
    expect(() => progress.select("A", "not-in-catalog")).toThrow();
    setSource("B");
    expect(() => progress.select("B", item.id)).toThrow();
    expect(progress.find("B")).toBeNull();
  });

  it("does not invent an accessory when an old profile has no appearance", () => {
    const { setSource, create } = setup();
    setSource("A", { legacyCompanion: {}, snapshot: { companion: { coins: 50 } } });
    expect(create().reconcile("A").state).toMatchObject({ coins: 50, ownedItemIds: [], equippedItemIds: [] });
  });

  it("retains a previously displayed paid look as a migration entitlement without a new debit", () => {
    const { setSource, create } = setup();
    const item = companionCatalog.find((entry) => entry.available && entry.price > 0 && entry.companionKind);
    setSource("A", { legacyCompanion: {}, snapshot: { companion: { coins: 9 }, profile: { assistant: { companionKind: item.companionKind } } } });
    const progress = create();
    expect(progress.reconcile("A").state).toMatchObject({ coins: 9, ownedItemIds: [item.id], equippedItemIds: [item.id] });
    expect(progress.select("A", item.id).state.coins).toBe(9);
  });

  it("rolls back the reward balance when receipt persistence fails", () => {
    const { database, setSource, create } = setup();
    setSource("A");
    const progress = create();
    const initial = progress.reconcile("A");
    setSource("A", { snapshot: { water: { consumedMl: 250, lastLoggedOn: today } } });
    database.exec("CREATE TRIGGER qa_fail_receipt BEFORE INSERT ON companion_reward_receipts BEGIN SELECT RAISE(ABORT, 'qa-failure'); END");
    expect(() => progress.reconcile("A")).toThrow("qa-failure");
    expect(progress.find("A").state).toEqual(initial.state);
    database.exec("DROP TRIGGER qa_fail_receipt");
    expect(progress.reconcile("A")).toMatchObject({ state: { xp: 5, coins: 1 }, awardedEvents: ["water_logged"] });
  });

  it("isolates accounts and cascades progress and receipts on deletion", () => {
    const { database, setSource, create } = setup();
    setSource("A", { snapshot: { water: { consumedMl: 250, lastLoggedOn: today } } });
    setSource("B");
    const progress = create();
    progress.reconcile("A");
    expect(progress.reconcile("B").state.coins).toBe(0);
    database.prepare("DELETE FROM users WHERE id=?").run("A");
    expect(progress.reconcile("A")).toBeNull();
    expect(progress.exportForUser("A")).toEqual({ progress: null, receipts: [] });
    expect(progress.find("B").state.coins).toBe(0);
  });

  it("does not turn an unowned paid appearance in a profile into ownership", () => {
    const paid = companionCatalog.find((item) => item.available && item.price > 0 && item.companionKind);
    const profile = { assistant: { companionKind: paid.companionKind } };
    expect(projectCompanionAppearance(profile, null).assistant.companionKind).toBe("robot");
    expect(projectCompanionAppearance(profile, { appearanceKind: paid.companionKind }).assistant.companionKind).toBe(paid.companionKind);
  });

  it("ignores future and invalid dates rather than minting rewards for planned facts", () => {
    const source = { snapshot: { meal: { items: [
      { id: "future", quantity: 100, eatenAt: "2099-01-01" },
      { id: "invalid", quantity: 100, eatenAt: "2026-02-31" },
    ] } } };
    expect(collectCompanionClaims(source, "2026-11-08T10:00:00.000Z").claims).toEqual([]);
  });

  it("does not reward moving an already processed meal to another day", () => {
    const { setSource, create } = setup();
    setSource("A");
    const progress = create();
    progress.initialize("A");
    setSource("A", { snapshot: { meal: { items: [{ id: "stable", quantity: 100, eatenAt: "2026-01-01" }] } } });
    expect(progress.reconcile("A").state.coins).toBe(2);
    setSource("A");
    progress.reconcile("A");
    setSource("A", { snapshot: { meal: { items: [{ id: "stable", quantity: 100, eatenAt: "2026-01-02" }] } } });
    expect(create().reconcile("A")).toMatchObject({ state: { coins: 2 }, awardedEvents: [] });
  });

  it("caps bulk historical additions and records the excess without deferring new money", () => {
    const items = Array.from({ length: 20 }, (_, index) => ({ id: `meal-${index}`, quantity: 100, eatenAt: `2026-01-${String(index + 1).padStart(2, "0")}` }));
    const source = { snapshot: { meal: { items } } };
    const first = collectCompanionClaims(source, "2026-11-08T10:00:00.000Z");
    expect(first.claims).toHaveLength(2);
    const known = new Set([...first.claims, ...first.sourceReceipts].map((receipt) => receipt.key));
    expect(collectCompanionClaims(source, "2026-11-09T10:00:00.000Z", known).claims).toEqual([]);
    expect(first.sourceReceipts.filter((row) => row.event === "source_meal_added")).toHaveLength(20);
  });

  it("does not reward future observations merely because time passes", () => {
    const source = { snapshot: { meal: { items: [{ id: "planned", quantity: 100, eatenAt: "2026-11-09" }] } } };
    const first = collectCompanionClaims(source, "2026-11-08T10:00:00.000Z");
    expect(first.claims).toEqual([]);
    expect(collectCompanionClaims(source, "2026-11-09T10:00:00.000Z", new Set(first.sourceReceipts.map((row) => row.key))).claims).toEqual([]);
  });

  it("does not retroactively award old unimported diary records or change revision on a plain reread", () => {
    const { setSource, create } = setup();
    setSource("A", { snapshot: { meal: { items: [{ id: "old", quantity: 100, eatenAt: today }] } } });
    const progress = create();
    const first = progress.reconcile("A");
    expect(first.state.coins).toBe(0);
    expect(progress.reconcile("A")).toMatchObject({ revision: first.revision, changed: false, awardedEvents: [] });
  });

  it("uses canonical completion evidence and does not reward skipped motivation tasks", () => {
    const now = "2026-11-08T10:00:00.000Z";
    const source = { user: { emailVerified: true, age: 30, height: 170, weight: 70 }, sessions: [{ createdAt: now }],
      snapshot: { profile: { assistant: { onboarding: { completedAt: now } }, weightHistory: [{ date: now, weight: 70 }],
        motivation: { history: [{ taskId: "skipped", completedAt: now, skipped: true }] } } } };
    const result = collectCompanionClaims(source, now);
    expect(result.claims.map((row) => row.event).sort()).toEqual(["login_daily", "onboarding_completed", "profile_completed", "registration_completed", "weight_updated"]);
    expect(collectCompanionClaims({ snapshot: { profile: { motivation: { history: [{ taskId: "done", completedAt: now, skipped: false }] } } } }, now).claims).toMatchObject([{ event: "goal_completed" }]);
  });
});
