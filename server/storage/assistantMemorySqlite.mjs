import { ASSISTANT_MEMORY_SQL_V1, ASSISTANT_MEMORY_UPSERT, readSqlAssistantMemory } from "./assistantMemorySql.mjs";

export const createSqliteAssistantMemoryStorage = (database) => {
  database.exec("PRAGMA busy_timeout = 5000");
  database.exec(ASSISTANT_MEMORY_SQL_V1);
  const find = (userId) => readSqlAssistantMemory(database.prepare("SELECT * FROM assistant_memory WHERE user_id = ?").get(userId));
  return {
    find,
    mutate: (userId, change) => {
      database.exec("BEGIN IMMEDIATE");
      try {
        if (!database.prepare("SELECT id FROM users WHERE id = ?").get(userId)) { database.exec("COMMIT"); return null; }
        const previous = find(userId), next = change(previous);
        if (next instanceof Promise) throw new Error("Assistant memory mutation must be synchronous.");
        const result = next === undefined ? previous : readSqlAssistantMemory(
          database.prepare(ASSISTANT_MEMORY_UPSERT).get(userId, JSON.stringify(next)));
        database.exec("COMMIT");
        return result;
      } catch (error) { database.exec("ROLLBACK"); throw error; }
    },
    delete: (userId) => database.prepare("DELETE FROM assistant_memory WHERE user_id = ?").run(userId).changes > 0,
  };
};
