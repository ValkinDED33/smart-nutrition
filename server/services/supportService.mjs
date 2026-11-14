import { createId } from "../lib/domain.mjs";
import {
  SupportApiError, assertSupportActor, supportCategories, supportStatuses, supportText,
  supportRequestId, sanitizeSupportContext, publicSupportTicket, publicSupportMessage,
} from "../lib/support.mjs";

const choice = (value, values) => {
  if (!values.includes(value)) throw new SupportApiError("SUPPORT_VALIDATION");
  return value;
};
const assertBody = (body) => {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new SupportApiError("SUPPORT_VALIDATION");
};
const integer = (value, fallback, max) => {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 1 || number > max) throw new SupportApiError("SUPPORT_VALIDATION");
  return number;
};
const readCursor = (value) => {
  if (!value) return null;
  try {
    const text = supportText(value, 1, 600);
    if (!/^[\w-]+$/.test(text)) throw new Error();
    const parsed = JSON.parse(Buffer.from(text, "base64url").toString());
    if (typeof parsed.updatedAt !== "string" || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(parsed.updatedAt) || !Number.isFinite(Date.parse(parsed.updatedAt))) throw new Error();
    return { updatedAt: parsed.updatedAt, id: supportText(parsed.id, 1, 100) };
  } catch { throw new SupportApiError("SUPPORT_VALIDATION"); }
};
const assertTicket = (ticket, actor, admin) => {
  assertSupportActor(actor, admin);
  if (!ticket || (!admin && ticket.userId !== actor.id)) throw new SupportApiError("SUPPORT_NOT_FOUND", 404);
};
const makeAudit = (actor, action, ticket, previousStatus) => ({
  id: createId("audit"), actorUserId: actor.id, actorRole: actor.role, action,
  targetType: "support_ticket", targetId: ticket.id,
  details: { ticketId: ticket.id, previousStatus, nextStatus: ticket.status }, createdAt: ticket.updatedAt,
});

export const createSupportService = ({ supportRepository: repository, logger = console }) => {
  const run = async (work) => {
    try {
      if (!repository) throw new SupportApiError("SUPPORT_UNAVAILABLE", 503);
      return await work();
    } catch (error) {
      if (error instanceof SupportApiError) throw error;
      logger.warn?.("[support] storage operation failed", { code: String(error?.code ?? error?.name ?? "UNAVAILABLE").slice(0, 64) });
      throw new SupportApiError("SUPPORT_UNAVAILABLE", 503);
    }
  };
  const authorize = async (user, admin) => {
    assertSupportActor(user, admin);
    const actor = await repository.actor(user.id);
    assertSupportActor(actor, admin);
    return actor;
  };
  return {
    create: (user, body = {}) => run(() => {
      assertSupportActor(user);
      assertBody(body);
      if (body.expectedUserId !== undefined && body.expectedUserId !== user.id) throw new SupportApiError("SUPPORT_CONFLICT", 409);
      const category = choice(body.category, supportCategories), subject = supportText(body.subject, 1, 120);
      const text = supportText(body.message, 10, 4000), requestId = supportRequestId(body.clientRequestId);
      const language = choice(body.language, ["uk", "pl"]), context = sanitizeSupportContext(body);
      return repository.create(user.id, requestId, ({ actor, existing, firstMessage }) => {
        assertSupportActor(actor);
        if (existing) {
          if (existing.subject !== subject || existing.category !== category || existing.language !== language || firstMessage?.text !== text) {
            throw new SupportApiError("SUPPORT_CONFLICT", 409);
          }
          return { result: { ticket: publicSupportTicket(existing), messages: [publicSupportMessage(firstMessage)] } };
        }
        const now = new Date().toISOString(), id = createId("support");
        const ticket = { id, userId: actor.id, userEmail: actor.email, userName: actor.name,
          language, category, subject, status: "new", ...context, createdAt: now, updatedAt: now,
          lastUserMessageAt: now, lastSupportMessageAt: null, messageSequence: 1, lastUserMessageSequence: 1,
          lastSupportMessageSequence: 0, lastUserReadSequence: 1, lastSupportReadSequence: 0, clientRequestId: requestId };
        const message = { id: createId("support-message"), ticketId: id, authorType: "user", authorUserId: actor.id,
          text, createdAt: now, sequence: 1, clientRequestId: requestId };
        return { insert: true, ticket, message, result: { ticket: publicSupportTicket(ticket), messages: [publicSupportMessage(message)] } };
      });
    }),
    list: (user, query = {}, admin = false) => run(async () => {
      await authorize(user, admin);
      const limit = integer(query.limit, 20, 50), cursor = readCursor(query.cursor);
      const status = query.status ? choice(query.status, supportStatuses) : null;
      const category = query.category ? choice(query.category, supportCategories) : null;
      const search = query.search ? supportText(query.search, 1, 120) : null;
      const rows = await repository.list({ userId: admin ? null : user.id, status, category, search, cursor, limit: limit + 1 });
      const items = rows.slice(0, limit), last = items.at(-1);
      const nextCursor = rows.length > limit && last ? Buffer.from(JSON.stringify({ updatedAt: last.updatedAt, id: last.id })).toString("base64url") : null;
      const counters = admin ? Object.fromEntries(supportStatuses.map((value) => [value, 0])) : null;
      if (admin) for (const row of await repository.counters()) counters[row.status] = row.count;
      return { items: items.map((ticket) => publicSupportTicket(ticket, admin)), nextCursor, ...(admin ? { counters } : {}) };
    }),
    get: (user, id, query = {}, admin = false) => run(async () => {
      const actor = await authorize(user, admin), ticket = await repository.ticket(supportText(id, 1, 100));
      assertTicket(ticket, actor, admin);
      const limit = integer(query.limit, 50, 100), before = integer(query.beforeSequence, 2147483647, 2147483647);
      const rows = await repository.messages(ticket.id, before, limit + 1), messages = rows.slice(0, limit).reverse();
      return { ticket: publicSupportTicket(ticket, admin), messages: messages.map(publicSupportMessage),
        nextBeforeSequence: rows.length > limit ? messages[0].sequence : null };
    }),
    reply: (user, id, body = {}, admin = false) => run(() => {
      assertSupportActor(user, admin);
      assertBody(body);
      const text = supportText(body.message, 10, 4000), requestId = supportRequestId(body.clientRequestId);
      return repository.mutate(supportText(id, 1, 100), user.id, requestId, ({ actor, ticket, duplicate }) => {
        assertTicket(ticket, actor, admin);
        if (duplicate) {
          if (duplicate.text !== text || duplicate.authorType !== (admin ? "support" : "user")) throw new SupportApiError("SUPPORT_CONFLICT", 409);
          return { result: { ticket: publicSupportTicket(ticket, admin), message: publicSupportMessage(duplicate) } };
        }
        if (ticket.status === "closed") throw new SupportApiError("SUPPORT_CLOSED", 409);
        const now = new Date().toISOString(), previousStatus = ticket.status, sequence = ticket.messageSequence + 1;
        const status = admin && ticket.status === "new" ? "in_progress"
          : !admin && ["waiting_for_user", "resolved"].includes(ticket.status) ? "in_progress" : ticket.status;
        const updated = { ...ticket, status, updatedAt: now, messageSequence: sequence,
          ...(admin ? { lastSupportMessageAt: now, lastSupportMessageSequence: sequence }
            : { lastUserMessageAt: now, lastUserMessageSequence: sequence }) };
        const message = { id: createId("support-message"), ticketId: ticket.id, authorType: admin ? "support" : "user",
          authorUserId: actor.id, text, createdAt: now, sequence, clientRequestId: requestId };
        return { ticket: updated, message, ...(admin ? { audit: makeAudit(actor, "support.ticket_replied", updated, previousStatus) } : {}),
          result: { ticket: publicSupportTicket(updated, admin), message: publicSupportMessage(message) } };
      });
    }),
    updateStatus: (user, id, body = {}) => run(() => {
      assertSupportActor(user, true);
      assertBody(body);
      const status = choice(body.status, supportStatuses);
      return repository.mutate(supportText(id, 1, 100), user.id, null, ({ actor, ticket }) => {
        assertTicket(ticket, actor, true);
        if (ticket.status === status) return { result: { ticket: publicSupportTicket(ticket, true) } };
        const updated = { ...ticket, status, updatedAt: new Date().toISOString() };
        return { ticket: updated, audit: makeAudit(actor, "support.ticket_status_changed", updated, ticket.status),
          result: { ticket: publicSupportTicket(updated, true) } };
      });
    }),
    markRead: (user, id, body = {}, admin = false) => run(() => {
      assertSupportActor(user, admin);
      assertBody(body);
      const sequence = integer(body.sequence, null, 2147483647);
      if (sequence == null) throw new SupportApiError("SUPPORT_VALIDATION");
      return repository.mutate(supportText(id, 1, 100), user.id, null, ({ actor, ticket }) => {
        assertTicket(ticket, actor, admin);
        if (sequence > ticket.messageSequence) throw new SupportApiError("SUPPORT_VALIDATION");
        const key = admin ? "lastSupportReadSequence" : "lastUserReadSequence";
        const updated = { ...ticket, [key]: Math.max(ticket[key], sequence) };
        return { ticket: updated, result: { ticket: publicSupportTicket(updated, admin) } };
      });
    }),
  };
};
