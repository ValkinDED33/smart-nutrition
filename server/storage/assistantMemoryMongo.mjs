export const createMongoAssistantMemoryStorage = async ({ client, database }) => {
  const memories = database.collection("assistant_memory"), users = database.collection("users");
  await memories.createIndex({ userId: 1 }, { unique: true });
  const read = (row) => row ? { ...row.data, userId: row.userId, revision: row.revision } : null;
  return {
    find: async (userId) => read(await memories.findOne({ userId })),
    mutate: async (userId, change) => {
      const session = client.startSession();
      try {
        return await session.withTransaction(async () => {
          const touched = await users.updateOne({ id: userId }, { $inc: { assistantMemoryRevision: 1 } }, { session });
          if (!touched.matchedCount) return null;
          const previous = read(await memories.findOne({ userId }, { session }));
          const next = change(previous);
          if (next instanceof Promise) throw new Error("Assistant memory mutation must be synchronous.");
          if (next === undefined) return previous;
          const revision = (previous?.revision ?? 0) + 1;
          await memories.updateOne({ userId }, { $set: { userId, revision, data: next } }, { session, upsert: true });
          return { ...next, userId, revision };
        }, { writeConcern: { w: "majority" } });
      } finally { await session.endSession(); }
    },
    delete: async (userId) => (await memories.deleteOne({ userId })).deletedCount > 0,
  };
};
