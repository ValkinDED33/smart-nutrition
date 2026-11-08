const eraseMongoCommunityUserData = async (database, userId, options = {}) => {
  await database.collection("community_profiles").deleteOne({ userId }, options);
  await database.collection("community_archives").deleteOne({ userId }, options);
  await database.collection("community_reports").deleteMany({ reporterId: userId }, options);
  await database.collection("community_pairs").updateMany({ members: userId }, { $set: { closed: true } }, options);
  await database.collection("community_messages").updateMany({ senderId: userId }, { $set: { text: "", deleted: true } }, options);
};

export const createMongoCommunityRepository = async ({ client, database, archiveLegacy = true }) => {
  const profiles = database.collection("community_profiles");
  const pairs = database.collection("community_pairs");
  const messages = database.collection("community_messages");
  const reports = database.collection("community_reports");
  const archives = database.collection("community_archives");
  const users = database.collection("users");
  for (const [collection, keys, options] of [
    [profiles, { userId: 1 }, { unique: true }],
    [profiles, { handle: 1 }, { unique: true }],
    [profiles, { discoverable: 1, nameKey: 1 }, {}],
    [pairs, { id: 1 }, { unique: true }],
    [pairs, { members: 1, id: 1 }, {}],
    [pairs, { requestId: 1 }, { unique: true, partialFilterExpression: { requestId: { $type: "string" } } }],
    [messages, { id: 1 }, { unique: true }],
    [messages, { conversationId: 1, sequence: 1 }, { unique: true }],
    [messages, { conversationId: 1, senderId: 1, clientMessageId: 1 }, { unique: true }],
    [messages, { senderId: 1 }, {}],
    [reports, { reporterId: 1, clientMessageId: 1 }, { unique: true }],
    [reports, { id: 1 }, { unique: true }],
    [reports, { status: 1, id: 1 }, {}],
    [archives, { userId: 1 }, { unique: true }],
  ]) await collection.createIndex(keys, options);

  if (archiveLegacy) await database.collection("states").aggregate([
    { $match: { community: { $exists: true } } },
    { $project: { _id: 0, userId: 1, data: "$community", archivedAt: { $literal: new Date().toISOString() } } },
    { $merge: { into: "community_archives", on: "userId", whenMatched: "keepExisting", whenNotMatched: "insert" } },
  ]).toArray();

  const options = (session) => ({ ...(session ? { session } : {}), projection: { _id: 0 } });
  const getUser = async (id, session) => {
    const user = await users.findOne({ id }, { ...options(session), projection: { _id: 0, id: 1, role: 1, appRole: 1, bannedAt: 1, emailVerified: 1 } });
    return user ? { ...user, role: user.appRole ?? String(user.role ?? "USER").toUpperCase(), emailVerified: user.emailVerified !== false } : null;
  };
  const getProfile = (id, session) => profiles.findOne({ userId: id }, { ...options(session), projection: { _id: 0, nameKey: 0 } });
  const getPair = (id, session) => pairs.findOne({ id }, options(session));
  const duplicate = (conversationId, senderId, clientMessageId, session) =>
    messages.findOne({ conversationId, senderId, clientMessageId }, options(session));
  const transaction = async (work, snapshot = false) => {
    const session = client.startSession();
    try {
      return await session.withTransaction(() => work(session), { writeConcern: { w: "majority" }, ...(snapshot ? { readConcern: { level: "snapshot" } } : {}) });
    } finally {
      await session.endSession();
    }
  };
  const touchUser = async (id, session) => {
    await users.updateOne({ id }, { $inc: { communityRevision: 1 } }, { session });
    return getUser(id, session);
  };
  return {
    user: getUser,
    profile: getProfile,
    pair: getPair,
    pairByRequest: (requestId) => pairs.findOne({ requestId }, options()),
    pairs: (userId, after, limit) => pairs.find({ members: userId, id: { $gt: after } }, options())
      .sort({ id: 1 }).limit(limit).toArray(),
    people: (actorId, prefix, after, limit) => {
      const text = prefix.slice(0, -1).replace(/!([!%_])/g, "$1");
      const regex = new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
      return profiles.aggregate([
        { $match: { discoverable: true, userId: { $gt: after, $ne: actorId }, $or: [{ handle: regex }, { nameKey: regex }] } },
        { $lookup: { from: "users", localField: "userId", foreignField: "id", as: "communityUser" } },
        { $match: { "communityUser.0": { $exists: true }, "communityUser.bannedAt": null, "communityUser.emailVerified": { $ne: false } } },
        { $lookup: { from: "community_pairs", let: { peer: "$userId" }, pipeline: [
          { $match: { members: actorId, "blockedBy.0": { $exists: true }, $expr: { $in: ["$$peer", "$members"] } } },
          { $limit: 1 }, { $project: { _id: 1 } },
        ], as: "blockedPair" } },
        { $match: { "blockedPair.0": { $exists: false } } },
        { $sort: { userId: 1 } }, { $limit: limit },
        { $project: { _id: 0, userId: 1, displayName: 1, handle: 1, discoverable: 1, updatedAt: 1 } },
      ]).toArray();
    },
    message: (id) => messages.findOne({ id }, options()),
    messages: (conversationId, before, limit) => messages.find({ conversationId, sequence: { $lt: before } }, options())
      .sort({ sequence: -1 }).limit(limit).toArray(),
    unread: (conversationId, actorId, sequence) => messages.countDocuments({
      conversationId, sequence: { $gt: sequence }, senderId: { $ne: actorId }, deleted: { $ne: true },
    }),
    archive: async (userId) => {
      const archive = await archives.findOne({ userId }, options());
      return archive ? { data: archive.data, archivedAt: archive.archivedAt, readOnly: true } : null;
    },
    reports: (after, limit, status = "open") => reports.find({ id: { $gt: after }, ...(status === "all" ? {} : { status }) }, options()).sort({ id: 1 }).limit(limit).toArray(),
    exportForUser: (id) => transaction(async (session) => {
      if (!await getUser(id, session)) return null;
      const archive = await archives.findOne({ userId: id }, options(session));
      const connections = await pairs.find({ members: id }, options(session)).sort({ id: 1 }).limit(10001).toArray();
      return { profile: await getProfile(id, session), connections,
        messages: await messages.find({ conversationId: { $in: connections.map((pair) => pair.id) } }, options(session))
          .sort({ conversationId: 1, sequence: 1 }).limit(10001).toArray(),
        reports: await reports.find({ reporterId: id }, options(session)).sort({ id: 1 }).limit(10001).toArray(),
        legacyArchive: archive ? { data: archive.data, archivedAt: archive.archivedAt, readOnly: true } : null };
    }, true),
    moderateReport: (id, actorId, mutate) => transaction(async (session) => {
      const actor = await touchUser(actorId, session);
      // Serialize concurrent reviewers, including a repeated decision after a retry.
      await reports.updateOne({ id }, { $inc: { moderationRevision: 1 } }, { session });
      const report = await reports.findOne({ id }, options(session));
      const change = mutate({ actor, report,
        message: report?.messageId ? await messages.findOne({ id: report.messageId }, options(session)) : null,
        profile: report ? await getProfile(report.targetUserId, session) : null });
      if (change.report) await reports.updateOne({ id }, { $set: change.report }, { session });
      await database.collection("audit_logs").insertOne(change.audit, { session });
      return change.result;
    }),
    changeProfile: (actorId, mutate) => transaction(async (session) => {
      const user = await touchUser(actorId, session);
      const profile = mutate(user, await getProfile(actorId, session));
      await profiles.updateOne({ userId: actorId }, {
        $set: { ...profile, nameKey: profile.displayName.normalize("NFKC").toLowerCase() },
      }, { session, upsert: true });
      return profile;
    }),
    changePair: (input, mutate) => transaction(async (session) => {
      const currentUsers = [], currentProfiles = [];
      for (const id of [input.actorId, input.peerId].sort()) {
        currentUsers.push(await touchUser(id, session));
        currentProfiles.push(await getProfile(id, session));
      }
      const context = {
        input, users: currentUsers, profiles: currentProfiles, pair: await getPair(input.pairId, session),
        duplicateMessage: input.clientMessageId ? await duplicate(input.pairId, input.actorId, input.clientMessageId, session) : null,
        referenceMessage: input.messageId ? await messages.findOne({ id: input.messageId }, options(session)) : null,
        duplicateReport: input.reportClientId ? await reports.findOne({ reporterId: input.actorId, clientMessageId: input.reportClientId }, options(session)) : null,
      };
      const change = mutate(context);
      if (change.pair) await pairs.updateOne({ id: change.pair.id }, { $set: change.pair }, { upsert: true, session });
      if (change.message) await messages.insertOne(change.message, { session });
      if (change.report) await reports.insertOne(change.report, { session });
      return change.result;
    }),
    eraseUserData: (userId, removeUser) => transaction(async (session) => {
      await removeUser(session);
      await eraseMongoCommunityUserData(database, userId, { session });
    }),
  };
};
