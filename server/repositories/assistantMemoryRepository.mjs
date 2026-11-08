import { promises as fs } from "node:fs";
import path from "node:path";

const record = (value) => Boolean(value && typeof value === "object" && !Array.isArray(value));
const text = (value) => typeof value === "string" ? value.trim().slice(0, 500) : "";
const list = (value) => [...new Set((Array.isArray(value) ? value : []).map(text).filter(Boolean))].slice(-16);
const key = (value) => {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,96}$/.test(value)) throw new Error("INVALID_MEMORY_OWNER");
  return value;
};
const score = (value, fallback) => Number.isFinite(Number(value)) ? Math.min(Math.max(Number(value), 0), 1) : fallback;
const normalize = (input = {}) => ({
  userId: key(input.userId), enabled: input.enabled !== false,
  assistantName: text(input.assistantName),
  personality: { warmth: score(input.personality?.warmth, 0.9), humor: score(input.personality?.humor, 0.4),
    strictness: score(input.personality?.strictness, 0.2), motivation: score(input.personality?.motivation, 0.8) },
  communicationStyle: text(input.communicationStyle) || "supportive",
  goals: list(input.goals), struggles: list(input.struggles), habits: list(input.habits),
  motivationTriggers: list(input.motivationTriggers), recentProblems: list(input.recentProblems),
  favoriteFoods: list(input.favoriteFoods), lastMood: text(input.lastMood) || null,
  historyCutoffAt: typeof input.historyCutoffAt === "string" && Number.isFinite(Date.parse(input.historyCutoffAt)) ? input.historyCutoffAt : null,
  updatedAt: typeof input.updatedAt === "string" && Number.isFinite(Date.parse(input.updatedAt)) ? input.updatedAt : new Date().toISOString(),
});
const merge = (previous, patch) => ({ ...previous, ...patch,
  goals: list([...(previous?.goals ?? []), ...(patch.goals ?? [])]),
  struggles: list([...(previous?.struggles ?? []), ...(patch.struggles ?? [])]),
  habits: list([...(previous?.habits ?? []), ...(patch.habits ?? [])]),
  motivationTriggers: list([...(previous?.motivationTriggers ?? []), ...(patch.motivationTriggers ?? [])]),
  recentProblems: list([...(previous?.recentProblems ?? []), ...(patch.recentProblems ?? [])]),
  favoriteFoods: list([...(previous?.favoriteFoods ?? []), ...(patch.favoriteFoods ?? [])]),
});
const conflict = () => {
  const error = new Error("ASSISTANT_MEMORY_CONFLICT");
  error.code = "ASSISTANT_MEMORY_CONFLICT";
  throw error;
};

export const createAssistantMemoryRepository = async ({ storage, dataDir, logger = console }) => {
  const owner = storage?.assistantMemory;
  if (!owner?.find || !owner?.mutate || !owner?.delete) throw new Error("CANONICAL_ASSISTANT_MEMORY_UNAVAILABLE");
  const migration = { imported: 0, existing: 0, skipped: 0, sourcePresent: false, needsReview: false };
  const findByUserId = async (userId) => {
    const value = await owner.find(key(userId));
    if (!value && migration.needsReview) throw new Error("ASSISTANT_MEMORY_MIGRATION_UNAVAILABLE");
    return value;
  };
  const change = async (userId, mutate, expectedRevision) => {
    const id = key(userId);
    const result = await owner.mutate(id, (previous) => {
      if (!previous && migration.needsReview) throw new Error("ASSISTANT_MEMORY_MIGRATION_UNAVAILABLE");
      if (expectedRevision !== undefined && expectedRevision !== (previous?.revision ?? 0)) conflict();
      const next = mutate(previous);
      if (next === undefined) return undefined;
      return normalize({ ...next, userId: id, updatedAt: new Date().toISOString() });
    });
    if (!result) throw new Error("ASSISTANT_MEMORY_OWNER_MISSING");
    return result;
  };

  if (dataDir) {
    let legacy;
    try {
      const raw = await fs.readFile(path.join(dataDir, "assistant-memory.json"), "utf8");
      legacy = JSON.parse(raw);
      if (!record(legacy)) throw new Error("INVALID_LEGACY_MEMORY");
      migration.sourcePresent = true;
    } catch (error) {
      if (error?.code !== "ENOENT") {
        migration.sourcePresent = true; migration.needsReview = true; legacy = null;
      }
    }
    for (const [userId, value] of Object.entries(legacy ?? {})) {
      if (!record(value) || !/^[a-zA-Z0-9_-]{1,96}$/.test(userId)) { migration.skipped++; continue; }
      let existed = false;
      let result;
      try {
        result = await owner.mutate(userId, (previous) => {
          if (previous) { existed = true; return undefined; }
          return normalize({ ...value, userId });
        });
      } catch {
        migration.needsReview = true;
        break;
      }
      if (!result) migration.skipped++;
      else if (existed) migration.existing++;
      else migration.imported++;
    }
    if (migration.sourcePresent) logger.info?.("[assistant-memory] canonical migration", migration);
    if (migration.needsReview) logger.warn?.("[assistant-memory] migration requires review", { code: "ASSISTANT_MEMORY_MIGRATION_UNAVAILABLE" });
  }

  return {
    findByUserId,
    migration,
    update: async (userId, mutate) => {
      const result = await change(userId, (previous) => previous?.enabled === false ? undefined : mutate(previous));
      return result.enabled === false ? null : result;
    },
    upsert: async (input) => {
      const result = await change(input.userId, (previous) => previous?.enabled === false ? undefined : merge(previous, input));
      return result.enabled === false ? null : result;
    },
    replace: (userId, input, expectedRevision) => change(userId, (previous) => ({ ...previous, ...input, historyCutoffAt: new Date().toISOString() }), expectedRevision),
    forget: (userId, expectedRevision) => change(userId, () => ({ enabled: false, historyCutoffAt: new Date().toISOString() }), expectedRevision),
    deleteByUserId: (userId) => owner.delete(key(userId)),
  };
};
