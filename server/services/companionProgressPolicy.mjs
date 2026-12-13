import policy from "./companionPolicyData.json" with { type: "json" };
import { isCatalogCompanionKind } from "../../contracts/assistantCompanionKinds.mjs";
import { createHash } from "node:crypto";
import { normalizeCompanionState, StateApiError } from "../lib/domain.mjs";

export const companionCatalog = policy.catalog;
if (new Set(companionCatalog.map((item) => item.id)).size !== companionCatalog.length ||
    companionCatalog.some((item) => !Number.isSafeInteger(item.price) || item.price < 0) ||
    companionCatalog.some((item) => (item.slot === "companion" || item.companionKind !== undefined) && !isCatalogCompanionKind(item.companionKind)) ||
    policy.rewards.some((reward) => ![reward.xp, reward.coins].every((value) => Number.isSafeInteger(value) && value >= 0))) {
  throw new Error("Invalid companion policy.");
}
const rewardMap = new Map(policy.rewards.map((reward) => [reward.event, reward]));
const achievementMap = new Map(policy.achievements.map((achievement) => [achievement.id, achievement]));
const milestoneForReward = {
  onboarding_completed: "onboarding_completed",
  meal_added: "first_meal_logged",
  water_logged: "first_water_logged",
  weight_updated: "first_weight_updated",
};

const dayOf = (value, today) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(value) || !Number.isFinite(Date.parse(value))) return null;
  const day = value.slice(0, 10);
  return new Date(`${day}T00:00:00.000Z`).toISOString().slice(0, 10) === day && day <= today ? day : null;
};

const companionEvidence = (source, now) => {
  const evidence = new Map();
  const today = now.slice(0, 10);
  const nextDay = new Date(Date.parse(`${today}T00:00:00.000Z`) + 86400000).toISOString().slice(0, 10);
  const add = (event, id, date, maxDay = today) => {
    const day = dayOf(date, "9999-12-31");
    if (!id || !day) return;
    const hash = createHash("sha256").update(String(id)).digest("hex");
    const key = `source:${event}:${hash}`;
    evidence.set(key, { key, event, day, hash, eligible: day <= maxDay && (event !== "login_daily" || day === today) });
  };
  const snapshot = source.snapshot ?? {};
  for (const session of source.sessions ?? []) add("login_daily", session.createdAt, session.createdAt);
  for (const entry of snapshot.meal?.items ?? []) {
    if (typeof entry.id === "string" && Number(entry.quantity) > 0) add("meal_added", entry.id, entry.eatenAt);
  }
  const water = snapshot.water ?? {};
  if (Number(water.consumedMl) > 0) add("water_logged", water.lastLoggedOn, water.lastLoggedOn, nextDay);
  for (const entry of water.history ?? []) {
    if (Number(entry.consumedMl) > 0) add("water_logged", entry.date, entry.date, nextDay);
  }
  for (const entry of [...(snapshot.profile?.weightHistory ?? []), ...(snapshot.profile?.measurementHistory ?? [])]) {
    if (Number(entry.weight) > 0) {
      const day = dayOf(entry.date, "9999-12-31");
      add("weight_updated", day, entry.date, nextDay);
    }
  }
  for (const entry of snapshot.profile?.motivation?.history ?? []) {
    if (entry.taskId && !entry.skipped) add("goal_completed", `${entry.taskId}|${entry.completedAt}`, entry.completedAt);
  }
  return [...evidence.values()];
};

export const collectCompanionClaims = (source, now = new Date().toISOString(), known = new Set(), baseline = false) => {
  const claims = new Map();
  const sourceReceipts = new Map();
  const today = now.slice(0, 10);
  const add = (event, sourceId) => {
    const key = `${event}:${sourceId}`;
    if (sourceId && !known.has(key)) claims.set(key, { key, event, sourceId });
  };
  const snapshot = source.snapshot ?? {};
  const profile = snapshot.profile ?? {};
  if (source.user?.emailVerified) add("registration_completed", "once");
  if (dayOf(profile.assistant?.onboarding?.completedAt, today)) add("onboarding_completed", "once");
  if ([source.user?.age, source.user?.height, source.user?.weight].every((value) => Number.isFinite(value) && value > 0)) add("profile_completed", "once");
  for (const evidence of companionEvidence(source, now)) {
    if (known.has(evidence.key)) continue;
    sourceReceipts.set(evidence.key, { key: evidence.key, event: `source_${evidence.event}`, sourceId: evidence.hash });
    const rewardKey = `${evidence.event}:${evidence.day}`;
    if (!evidence.eligible || known.has(rewardKey) || claims.has(rewardKey)) continue;
    if (!baseline) {
      const slots = [1, 2].map((slot) => `issued:${evidence.event}:${today}:${slot}`);
      const slot = slots.find((key) => !known.has(key) && !sourceReceipts.has(key));
      if (!slot) continue;
      sourceReceipts.set(slot, { key: slot, event: `issued_${evidence.event}`, sourceId: today });
    }
    add(evidence.event, evidence.day);
  }
  return { claims: [...claims.values()], sourceReceipts: [...sourceReceipts.values()] };
};

export const applyServerCompanionReward = (previous, event, now) => {
  const reward = rewardMap.get(event);
  if (!reward) throw new StateApiError("INVALID_COMPANION_REWARD", "Unknown reward.");
  if (![previous.xp + reward.xp, previous.coins + reward.coins].every(Number.isSafeInteger)) {
    throw new StateApiError("COMPANION_PROGRESS_REVIEW_REQUIRED", "Companion progress needs review before it can change.");
  }
  let state = normalizeCompanionState({
    ...previous, xp: previous.xp + reward.xp, coins: previous.coins + reward.coins, updatedAt: now,
  });
  const ids = [milestoneForReward[event], state.level >= 2 ? "level_2_reached" : null, state.level >= 5 ? "level_5_reached" : null];
  for (const id of ids) {
    if (!id || state.achievements.some((achievement) => achievement.id === id)) continue;
    const achievement = achievementMap.get(id);
    if (achievement) state = { ...state, achievements: [...state.achievements, { ...achievement, unlockedAt: now }] };
  }
  return state;
};

export const createLegacyCompanionProgress = (source, now) => {
  const kind = source.snapshot?.profile?.assistant?.companionKind;
  const item = kind ? companionCatalog.find((candidate) => candidate.companionKind === kind) : undefined;
  const state = normalizeCompanionState(source.snapshot?.companion);
  if (item) {
    state.ownedItemIds = [...new Set([...state.ownedItemIds, item.id])];
    state.equippedItemIds = [...state.equippedItemIds.filter((id) => companionCatalog.find((candidate) => candidate.id === id)?.slot !== item.slot), item.id];
  }
  return { state, appearanceKind: item?.price === 0 ? null : kind ?? null,
    importedAt: now, revision: 1, ...collectCompanionClaims(source, now, new Set(), true) };
};

export const createEmptyCompanionProgress = (source, now) => ({
  state: normalizeCompanionState({ createdAt: now, updatedAt: now }), appearanceKind: null,
  importedAt: null, revision: 1, claims: [], sourceReceipts: companionEvidence(source, now)
    .filter((evidence) => evidence.event !== "login_daily" || !evidence.eligible)
    .map((evidence) => ({ key: evidence.key, event: `source_${evidence.event}`, sourceId: evidence.hash })),
});

export const publicCompanionState = (record, userId, profile = null) => {
  if (!record) return null;
  const state = record.state;
  const kind = record.appearanceKind ?? profile?.assistant?.companionKind ?? record.profileCompanionKind;
  const selected = kind ? companionCatalog.find((item) => item.companionKind === kind &&
    (item.price === 0 || state.ownedItemIds.includes(item.id))) : undefined;
  const freeIds = companionCatalog.filter((item) => item.available && item.price === 0).map((item) => item.id);
  return { ...state, ownedItemIds: [...new Set([...state.ownedItemIds, ...freeIds])],
    equippedItemIds: selected ? [...state.equippedItemIds.filter((id) => companionCatalog.find((item) => item.id === id)?.slot !== selected.slot), selected.id] : state.equippedItemIds,
    serverUserId: userId, serverRevision: record.revision };
};

export const projectCompanionAppearance = (profile, record) => {
  if (!profile?.assistant) return profile;
  const selected = record?.appearanceKind;
  const requested = profile.assistant.companionKind;
  const freeChoice = companionCatalog.some((item) => item.available && item.price === 0 && item.companionKind === requested);
  const kind = selected ?? (freeChoice ? requested : "robot");
  return { ...profile, assistant: { ...profile.assistant, companionKind: kind, assistantAvatar: kind } };
};

export const evolveCompanionProgress = (record, source, receipts, now, itemId = null) => {
  if (source.user?.bannedAt) throw new StateApiError("ACCOUNT_BANNED", "This account cannot be used right now.");
  let state = record?.state ?? normalizeCompanionState(null);
  if (![state.xp, state.coins].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    throw new StateApiError("COMPANION_PROGRESS_REVIEW_REQUIRED", "Companion progress needs review before it can change.");
  }
  let appearanceKind = record?.appearanceKind ?? null;
  const { claims, sourceReceipts } = collectCompanionClaims(source, now, receipts);
  for (const claim of claims) state = applyServerCompanionReward(state, claim.event, now);
  if (itemId !== null) {
    const item = companionCatalog.find((candidate) => candidate.id === itemId && candidate.available);
    if (!item) throw new StateApiError("COMPANION_ITEM_UNAVAILABLE", "This appearance is unavailable.");
    if (!state.ownedItemIds.includes(item.id)) {
      if (state.coins < item.price) throw new StateApiError("COMPANION_COINS_REQUIRED", "Not enough coins for this appearance.");
      state = { ...state, coins: state.coins - item.price, ownedItemIds: [...state.ownedItemIds, item.id], updatedAt: now };
    }
    if (!state.equippedItemIds.includes(item.id)) {
      state = { ...state, equippedItemIds: [...state.equippedItemIds.filter((id) => companionCatalog.find((candidate) => candidate.id === id)?.slot !== item.slot), item.id], updatedAt: now };
    }
    if (item.companionKind) appearanceKind = item.companionKind;
  }
  const changed = !record || state !== record.state || appearanceKind !== record.appearanceKind || sourceReceipts.length > 0;
  return { state, appearanceKind, importedAt: record?.importedAt ?? null,
    revision: (record?.revision ?? 0) + (changed ? 1 : 0), claims, sourceReceipts, changed,
    awardedEvents: [...new Set(claims.map((claim) => claim.event))],
    profileCompanionKind: source.snapshot?.profile?.assistant?.companionKind ?? null };
};
