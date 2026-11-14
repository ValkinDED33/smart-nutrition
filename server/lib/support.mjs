export const supportCategories = ["bug", "account", "ai", "nutrition", "payment", "suggestion", "other"];
export const supportStatuses = ["new", "in_progress", "waiting_for_user", "resolved", "closed"];
export const canManageSupport = (role) => ["ADMIN", "OWNER", "SUPER_ADMIN"].includes(role);

export class SupportApiError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}

export const assertSupportActor = (actor, admin = false) => {
  if (!actor?.id) throw new SupportApiError("SUPPORT_UNAUTHORIZED", 401);
  if (actor.bannedAt || actor.emailVerified === false || (admin && !canManageSupport(actor.role))) {
    throw new SupportApiError("SUPPORT_FORBIDDEN", 403);
  }
};
export const supportText = (value, min, max) => {
  if (typeof value !== "string") throw new SupportApiError("SUPPORT_VALIDATION");
  const text = value.trim();
  if (text.length < min || text.length > max) throw new SupportApiError("SUPPORT_VALIDATION");
  return text;
};
export const supportRequestId = (value) => {
  if (value == null) return null;
  const id = supportText(value, 8, 100);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new SupportApiError("SUPPORT_VALIDATION");
  return id;
};
export const publicSupportTicket = (ticket, admin = false) => {
  const { clientRequestId, ...value } = ticket;
  void clientRequestId;
  const unread = admin ? ticket.lastUserMessageSequence > ticket.lastSupportReadSequence
    : ticket.lastSupportMessageSequence > ticket.lastUserReadSequence;
  if (admin) return { ...value, unread };
  const { userEmail, userName, sourcePath, clientContext, lastSupportReadSequence, ...own } = value;
  void userEmail; void userName; void sourcePath; void clientContext; void lastSupportReadSequence;
  return { ...own, unread };
};
export const publicSupportMessage = ({ clientRequestId, ...message }) => {
  void clientRequestId;
  return message;
};

const optionalContextText = (value, max) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
export const sanitizeSupportContext = (body) => {
  // Only path and three low-risk diagnostics fields; query strings can contain auth tokens.
  const rawPath = optionalContextText(body?.sourcePath, 1000);
  const sourcePath = rawPath?.startsWith("/") && !rawPath.startsWith("//")
    ? rawPath.split(/[?#]/)[0].slice(0, 300) : null;
  const context = body?.clientContext;
  const redact = (text) => text && /(?:bearer\s|password\s*[=:]|(?:access|refresh|api)[_-]?(?:token|key)\s*[=:]|cookie\s*[=:]|eyJ[\w-]+\.[\w-]+\.[\w-]+|sk-proj-|xkeysib-|gsk_)/i.test(text) ? null : text;
  return { sourcePath, clientContext: context && typeof context === "object" && !Array.isArray(context) ? {
    userAgent: redact(optionalContextText(context.userAgent, 500)),
    platform: redact(optionalContextText(context.platform, 120)),
    screen: /^\d{2,5}x\d{2,5}$/.test(context.screen ?? "") ? context.screen : null,
  } : null };
};
