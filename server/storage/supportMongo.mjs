export const createMongoSupportRepository = async ({ client, database }) => {
  const tickets = database.collection("support_tickets"), messages = database.collection("support_messages");
  const users = database.collection("users");
  for (const [collection, keys, options] of [
    [tickets, { id: 1 }, { unique: true }],
    [tickets, { userId: 1, updatedAt: -1, id: -1 }, {}],
    [tickets, { status: 1, updatedAt: -1, id: -1 }, {}],
    [tickets, { category: 1, updatedAt: -1, id: -1 }, {}],
    [tickets, { userId: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } }],
    [messages, { id: 1 }, { unique: true }],
    [messages, { ticketId: 1, createdAt: 1 }, {}],
    [messages, { ticketId: 1, sequence: 1 }, { unique: true }],
    [messages, { authorUserId: 1 }, {}],
    [messages, { ticketId: 1, authorUserId: 1, clientRequestId: 1 }, { unique: true, partialFilterExpression: { clientRequestId: { $type: "string" } } }],
  ]) await collection.createIndex(keys, options);
  const options = (session) => ({ ...(session ? { session } : {}), projection: { _id: 0 } });
  const actor = async (id, session) => {
    const user = await users.findOne({ id }, options(session));
    return user ? { id: user.id, email: user.email, name: user.name,
      role: user.appRole ?? String(user.role ?? "USER").toUpperCase(),
      emailVerified: user.emailVerified !== false, bannedAt: user.bannedAt } : null;
  };
  const transaction = async (work) => {
    const session = client.startSession();
    try { return await session.withTransaction(() => work(session), { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }); }
    finally { await session.endSession(); }
  };
  const commit = async (change, session) => {
    if (change.insert) await tickets.insertOne(change.ticket, { session });
    else if (change.ticket) await tickets.replaceOne({ id: change.ticket.id }, change.ticket, { session });
    if (change.message) await messages.insertOne(change.message, { session });
    if (change.audit) await database.collection("audit_logs").insertOne(change.audit, { session });
    return change.result;
  };
  return {
    actor,
    ticket: (id) => tickets.findOne({ id }, options()),
    list: ({ userId, status, category, search, cursor, limit }) => {
      const filter = { ...(userId ? { userId } : {}), ...(status ? { status } : {}), ...(category ? { category } : {}) };
      const and = [];
      if (search) {
        const regex = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        and.push({ $or: ["subject", "id", "userName", "userEmail"].map((key) => ({ [key]: regex })) });
      }
      if (cursor) and.push({ $or: [{ updatedAt: { $lt: cursor.updatedAt } }, { updatedAt: cursor.updatedAt, id: { $lt: cursor.id } }] });
      if (and.length) filter.$and = and;
      return tickets.find(filter, options()).sort({ updatedAt: -1, id: -1 }).limit(limit).toArray();
    },
    messages: (ticketId, before, limit) => messages.find({ ticketId, sequence: { $lt: before } }, options())
      .sort({ sequence: -1 }).limit(limit).toArray(),
    counters: () => tickets.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } },
      { $project: { _id: 0, status: "$_id", count: 1 } }]).toArray(),
    create: (actorId, requestId, build) => transaction(async (session) => {
      await users.updateOne({ id: actorId }, { $inc: { supportRevision: 1 } }, { session });
      const existing = requestId ? await tickets.findOne({ userId: actorId, clientRequestId: requestId }, options(session)) : null;
      const firstMessage = existing ? await messages.findOne({ ticketId: existing.id, sequence: 1 }, options(session)) : null;
      return commit(build({ actor: await actor(actorId, session), existing, firstMessage }), session);
    }),
    mutate: (id, actorId, requestId, build) => transaction(async (session) => {
      await users.updateOne({ id: actorId }, { $inc: { supportRevision: 1 } }, { session });
      const ticket = await tickets.findOne({ id }, options(session));
      const duplicate = requestId ? await messages.findOne({ ticketId: id, authorUserId: actorId, clientRequestId: requestId }, options(session)) : null;
      return commit(build({ actor: await actor(actorId, session), ticket, duplicate }), session);
    }),
    eraseUserData: async (userId, session) => {
      const rows = await tickets.find({ userId }, { ...options(session), projection: { id: 1 } }).toArray();
      if (rows.length) await messages.deleteMany({ ticketId: { $in: rows.map((row) => row.id) } }, { session });
      await tickets.deleteMany({ userId }, { session });
      await messages.updateMany({ authorUserId: userId }, { $set: { authorUserId: "deleted-user" }, $unset: { clientRequestId: "" } }, { session });
    },
    exportForUser: (id) => transaction(async (session) => {
      const ownTickets = await tickets.find({ userId: id }, options(session)).sort({ id: 1 }).limit(10001).toArray();
      const ownMessages = await messages.find({ ticketId: { $in: ownTickets.map((ticket) => ticket.id) } }, options(session))
        .sort({ ticketId: 1, sequence: 1 }).limit(10001).toArray();
      return { tickets: ownTickets, messages: ownMessages };
    }),
  };
};
