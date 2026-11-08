import { ASSISTANT_MEMORY_UPSERT, readSqlAssistantMemory } from "./assistantMemorySql.mjs";

export const createPostgresAssistantMemoryStorage = (pool) => ({
  find: async (userId) => readSqlAssistantMemory((await pool.query("SELECT * FROM assistant_memory WHERE user_id = $1", [userId])).rows[0]),
  mutate: async (userId, change) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (!(await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [userId])).rows.length) { await client.query("COMMIT"); return null; }
      const previous = readSqlAssistantMemory((await client.query("SELECT * FROM assistant_memory WHERE user_id = $1", [userId])).rows[0]);
      const next = change(previous);
      if (next instanceof Promise) throw new Error("Assistant memory mutation must be synchronous.");
      let parameter = 0;
      const result = next === undefined ? previous : readSqlAssistantMemory((await client.query(
        ASSISTANT_MEMORY_UPSERT.replaceAll("?", () => `$${++parameter}`), [userId, JSON.stringify(next)],
      )).rows[0]);
      await client.query("COMMIT");
      return result;
    } catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  },
  delete: async (userId) => (await pool.query("DELETE FROM assistant_memory WHERE user_id = $1", [userId])).rowCount > 0,
});
