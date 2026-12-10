import { createHash, randomUUID } from "node:crypto";
import { CommunityApiError } from "../lib/domain.mjs";

const fail = (code, status = 400) => { throw new CommunityApiError(code, status); };
const NOT_FOUND = "COMMUNITY_NOT_FOUND";
const FORBIDDEN = "COMMUNITY_FORBIDDEN";
const INVALID = "COMMUNITY_INVALID_INPUT";
const key = (value) => {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,96}$/.test(value)) fail(INVALID);
  return value;
};
const clientKey = (value) => { const id = key(value); if (id.length < 8) fail(INVALID); return id; };
const active = (user) => Boolean(user && !user.bannedAt && user.emailVerified !== false);
const requireActive = (user) => { if (!active(user)) fail(FORBIDDEN, 403); };
const pairIdFor = (a, b) => createHash("sha256").update(JSON.stringify([a, b].sort())).digest("hex");
const publicProfile = (profile) => profile ? {
  userId: profile.userId, displayName: profile.displayName, handle: profile.handle,
} : null;
const pageSize = (value) => Math.min(Math.max(Number.parseInt(value, 10) || 20, 1), 50);
const cursorKey = (value) => value ? key(value) : "";
const page = (items, limit, getCursor) => ({
  items: items.slice(0, limit), nextCursor: items.length > limit ? getCursor(items[limit - 1]) : null,
});
const initialPair = (actorId, peerId) => ({
  id: pairIdFor(actorId, peerId), members: [actorId, peerId].sort(), requestId: null,
  state: "none", fromId: null, blockedBy: [], readCursors: [], lastSequence: 0,
  updatedAt: new Date().toISOString(), closed: false,
});
const peerFor = (pair, actorId) => {
  if (!pair?.members.includes(actorId)) fail(NOT_FOUND, 404);
  return pair.members.find((id) => id !== actorId);
};
const requireContext = (context, allowMissingPeer = false) => {
  requireActive(context.users.find((user) => user?.id === context.input.actorId));
  if (!allowMissingPeer && !active(context.users.find((user) => user?.id === context.input.peerId))) fail(NOT_FOUND, 404);
};
const requireCanSend = (pair, actorId) => {
  peerFor(pair, actorId);
  if (pair.closed || pair.state !== "accepted" || pair.blockedBy.length) fail(FORBIDDEN, 403);
};

export const createCommunityService = ({ communityRepository: repository, archiveRepository = repository, logger = console }) => {
  const actor = async (user, owner = repository) => {
    if (!owner) fail("COMMUNITY_UNAVAILABLE", 503);
    requireActive(await owner.user(key(user?.id)));
    return user.id;
  };
  const pairForActor = async (user, id) => {
    const actorId = await actor(user);
    const pair = await repository.pair(key(id));
    const peerId = peerFor(pair, actorId);
    return { pair, actorId, peerId, pairId: pair.id };
  };
  const summarizePair = async (pair, actorId) => {
    const peerId = peerFor(pair, actorId);
    const peerUser = await repository.user(peerId);
    const peer = active(peerUser) ? publicProfile(await repository.profile(peerId)) : null;
    const readSequence = pair.readCursors.find((entry) => entry.userId === actorId)?.sequence ?? 0;
    return {
      id: pair.id, requestId: pair.requestId,
      peer: peer ?? { userId: peerId, displayName: null, handle: null },
      state: pair.closed || !peer ? "removed" : pair.state,
      incoming: pair.state === "pending" && pair.fromId !== actorId,
      blocked: pair.blockedBy.length > 0, blockedByMe: pair.blockedBy.includes(actorId),
      canMessage: Boolean(peer && !pair.closed && pair.state === "accepted" && !pair.blockedBy.length),
      conversationId: pair.lastSequence || pair.state === "accepted" ? pair.id : null,
      unread: await repository.unread(pair.id, actorId, readSequence),
      updatedAt: pair.updatedAt,
    };
  };
  const change = (input, mutate) => repository.changePair(input, mutate);
  const methods = {
    capabilities: () => ({ version: 2, enabled: Boolean(repository), features: repository ? ["people", "requests", "direct_messages"] : [] }),
    getProfile: async (user) => {
      const actorId = await actor(user);
      return { profile: await repository.profile(actorId) };
    },
    saveProfile: async (user, input) => {
      const actorId = await actor(user);
      const displayName = typeof input?.displayName === "string" ? input.displayName.trim() : "";
      const handle = typeof input?.handle === "string" ? input.handle.trim().toLowerCase() : "";
      if (displayName.length < 2 || displayName.length > 60 || [...displayName].some((character) => character.charCodeAt(0) <= 0x1f || character.charCodeAt(0) === 0x7f) || !/^[a-z0-9_]{3,30}$/.test(handle) || typeof input?.discoverable !== "boolean") fail(INVALID);
      try {
        const profile = await repository.changeProfile(actorId, (currentUser) => {
          requireActive(currentUser);
          return { userId: actorId, displayName, handle, discoverable: input.discoverable, updatedAt: new Date().toISOString() };
        });
        if (!profile || profile.userId !== actorId) fail("COMMUNITY_UNAVAILABLE", 503);
        return { profile };
      } catch (error) {
        if (error instanceof CommunityApiError) throw error;
        if (error?.code === 11000 || error?.code === "23505" || String(error?.message).includes("UNIQUE constraint failed")) fail("COMMUNITY_HANDLE_TAKEN", 409);
        throw error;
      }
    },
    searchPeople: async (user, input = {}) => {
      const actorId = await actor(user);
      const query = typeof input?.q === "string" ? input.q.trim().normalize("NFKC").toLowerCase() : "";
      if (query.length < 3 || query.length > 40) fail(INVALID);
      const limit = pageSize(input.limit), after = cursorKey(input.cursor);
      const prefix = query.replace(/[!%_]/g, "!$&") + "%";
      const candidates = await repository.people(actorId, prefix, after, limit + 1);
      const visible = [];
      for (const profile of candidates) {
        if (profile.userId === actorId || !active(await repository.user(profile.userId))) continue;
        const pair = await repository.pair(pairIdFor(actorId, profile.userId));
        if (pair?.blockedBy.length) continue;
        visible.push(publicProfile(profile));
      }
      return page(visible, limit, (profile) => profile.userId);
    },
    listConnections: async (user, input = {}) => {
      const actorId = await actor(user), limit = pageSize(input.limit);
      const pairs = await repository.pairs(actorId, cursorKey(input.cursor), limit + 1);
      const result = page(pairs, limit, (item) => item.id);
      const items = [];
      for (const pair of result.items) items.push(await summarizePair(pair, actorId));
      return { items, nextCursor: result.nextCursor };
    },
    requestFriend: async (user, input) => {
      const actorId = await actor(user), peerId = key(input?.userId);
      if (actorId === peerId) fail(INVALID);
      const result = await change({ actorId, peerId, pairId: pairIdFor(actorId, peerId) }, (context) => {
        requireContext(context);
        const pair = context.pair ?? initialPair(actorId, peerId);
        const ownProfile = context.profiles.find((profile) => profile?.userId === actorId);
        const targetProfile = context.profiles.find((profile) => profile?.userId === peerId);
        if (!ownProfile || !targetProfile?.discoverable || pair.closed) fail(NOT_FOUND, 404);
        if (pair.blockedBy.length) fail(FORBIDDEN, 403);
        if (pair.state === "pending" || pair.state === "accepted") return { result: pair };
        pair.state = "pending"; pair.fromId = actorId; pair.requestId = randomUUID();
        pair.updatedAt = new Date().toISOString();
        return { pair, result: pair };
      });
      return { connection: await summarizePair(result, actorId) };
    },
    respondRequest: async (user, requestId, action) => {
      const actorId = await actor(user);
      if (!["accept", "decline", "cancel"].includes(action)) fail(INVALID);
      const existing = await repository.pairByRequest(key(requestId));
      const peerId = peerFor(existing, actorId);
      const result = await change({ actorId, peerId, pairId: existing.id }, (context) => {
        requireContext(context);
        const pair = context.pair;
        if (!pair || pair.requestId !== requestId || pair.closed) fail(NOT_FOUND, 404);
        if (pair.blockedBy.length || (action === "cancel" ? pair.fromId !== actorId : pair.fromId === actorId)) fail(FORBIDDEN, 403);
        const desired = action === "accept" ? "accepted" : action === "decline" ? "declined" : "cancelled";
        if (pair.state === desired) return { result: pair };
        if (pair.state !== "pending") fail("COMMUNITY_CONFLICT", 409);
        pair.state = desired; pair.updatedAt = new Date().toISOString();
        return { pair, result: pair };
      });
      return { connection: await summarizePair(result, actorId) };
    },
    disconnect: async (user, id) => {
      const input = await pairForActor(user, id);
      const pair = await change(input, (context) => {
        requireContext(context, true);
        const current = context.pair;
        if (!current || current.state === "none") fail(NOT_FOUND, 404);
        current.state = "removed"; current.updatedAt = new Date().toISOString();
        return { pair: current, result: current };
      });
      return { connection: await summarizePair(pair, input.actorId) };
    },
    setBlocked: async (user, targetId, blocked) => {
      const actorId = await actor(user), peerId = key(targetId);
      if (actorId === peerId) fail(INVALID);
      const pair = await change({ actorId, peerId, pairId: pairIdFor(actorId, peerId) }, (context) => {
        requireContext(context, true);
        const current = context.pair ?? initialPair(actorId, peerId);
        if (!context.pair && !context.profiles.find((profile) => profile?.userId === peerId)?.discoverable) fail(NOT_FOUND, 404);
        current.blockedBy = current.blockedBy.filter((id) => id !== actorId);
        if (blocked) { current.blockedBy.push(actorId); current.state = "removed"; }
        current.updatedAt = new Date().toISOString();
        return { pair: current, result: current };
      });
      return { connection: await summarizePair(pair, actorId) };
    },
    listMessages: async (user, id, input = {}) => {
      const { pair, actorId, peerId } = await pairForActor(user, id);
      const limit = pageSize(input.limit);
      const before = input.before ? Number(input.before) : Number.MAX_SAFE_INTEGER;
      if (!Number.isSafeInteger(before) || before < 1) fail(INVALID);
      const messages = await repository.messages(pair.id, before, limit + 1);
      return { ...page(messages, limit, (message) => String(message.sequence)),
        peerReadSequence: pair.readCursors.find((entry) => entry.userId === peerId)?.sequence ?? 0,
        canMessage: !pair.closed && pair.state === "accepted" && !pair.blockedBy.length && active(await repository.user(peerId)), actorId };
    },
    sendMessage: async (user, id, input) => {
      const info = await pairForActor(user, id), clientMessageId = clientKey(input?.clientMessageId);
      const text = typeof input?.text === "string" ? input.text.trim() : "";
      if (!text || text.length > 2000 || text.includes("\u0000")) fail(INVALID);
      const message = await change({ ...info, clientMessageId }, (context) => {
        requireContext(context); requireCanSend(context.pair, info.actorId);
        if (context.duplicateMessage) {
          if (context.duplicateMessage.text !== text || context.duplicateMessage.deleted) fail("COMMUNITY_CONFLICT", 409);
          return { result: context.duplicateMessage };
        }
        const pair = context.pair;
        pair.lastSequence += 1; pair.updatedAt = new Date().toISOString();
        const message = { id: randomUUID(), conversationId: pair.id, sequence: pair.lastSequence,
          senderId: info.actorId, clientMessageId, text, createdAt: pair.updatedAt, deleted: false };
        return { pair, message, result: message };
      });
      if (!message?.id) fail("COMMUNITY_UNAVAILABLE", 503);
      return { message };
    },
    markRead: async (user, id, input) => {
      const info = await pairForActor(user, id), messageId = key(input?.messageId);
      return change({ ...info, messageId }, (context) => {
        requireContext(context, true);
        const message = context.referenceMessage, pair = context.pair;
        if (!message || message.conversationId !== pair.id) fail(NOT_FOUND, 404);
        const previous = pair.readCursors.find((entry) => entry.userId === info.actorId)?.sequence ?? 0;
        const sequence = Math.max(previous, message.sequence);
        pair.readCursors = pair.readCursors.filter((entry) => entry.userId !== info.actorId);
        pair.readCursors.push({ userId: info.actorId, sequence });
        return { pair, result: { readSequence: sequence } };
      });
    },
    reportContent: async (user, input) => {
      if (Boolean(input?.messageId) === Boolean(input?.targetUserId)) fail(INVALID);
      let info;
      if (input.messageId) info = await pairForActor(user, key(input.conversationId));
      else {
        const actorId = await actor(user), peerId = key(input.targetUserId);
        if (actorId === peerId) fail(INVALID);
        info = { actorId, peerId, pairId: pairIdFor(actorId, peerId) };
      }
      const messageId = input.messageId ? key(input.messageId) : null;
      const reportClientId = clientKey(input.clientMessageId);
      const reason = typeof input?.reason === "string" ? input.reason.trim() : "";
      if (reason.length < 3 || reason.length > 500) fail(INVALID);
      return change({ ...info, messageId, reportClientId }, (context) => {
        requireContext(context, true);
        if (messageId) {
          if (!context.referenceMessage || context.referenceMessage.conversationId !== info.pairId || context.referenceMessage.senderId === info.actorId) fail(NOT_FOUND, 404);
        } else if (!context.pair && !context.profiles.find((profile) => profile?.userId === info.peerId)?.discoverable) fail(NOT_FOUND, 404);
        if (context.duplicateReport) {
          if (context.duplicateReport.messageId !== messageId || context.duplicateReport.targetUserId !== info.peerId || context.duplicateReport.reason !== reason) fail("COMMUNITY_CONFLICT", 409);
          return { result: { reportId: context.duplicateReport.id, status: context.duplicateReport.status } };
        }
        const report = { id: randomUUID(), reporterId: info.actorId, targetUserId: info.peerId, messageId, conversationId: context.pair?.id ?? null,
          clientMessageId: reportClientId, reason, status: "open", createdAt: new Date().toISOString() };
        return { report, result: { reportId: report.id, status: report.status } };
      });
    },
    getArchive: async (user, expectedUserId) => {
      if (expectedUserId !== undefined && expectedUserId !== user.id) fail(FORBIDDEN, 403);
      const actorId = await actor(user, archiveRepository);
      return { userId: actorId, archive: await archiveRepository.archive(actorId) };
    },
  };
  return Object.fromEntries(Object.entries(methods).map(([operation, run]) => [operation,
    operation === "capabilities" ? run : async (...args) => {
      try { return await run(...args); }
      catch (error) {
        if (error instanceof CommunityApiError) throw error;
        logger.warn?.("[community] operation failed", { operation, code: String(error?.code ?? error?.name ?? "STORAGE_FAILURE").slice(0, 80) });
        throw new CommunityApiError("COMMUNITY_UNAVAILABLE", 503);
      }
    },
  ]));
};
