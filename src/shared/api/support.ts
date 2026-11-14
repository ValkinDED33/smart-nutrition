import { AuthApiError } from "./authProvider";
import { RemoteRequestError, requestRemote } from "./authRemote";
import { supportCategories, supportStatuses, type CreateSupportTicketInput, type SupportListQuery, type SupportMessage,
  type SupportStatus, type SupportThread, type SupportTicket, type SupportTicketPage } from "../types/support";

export class SupportApiError extends Error {
  constructor(readonly code: string, readonly status = 0) { super(code); this.name = "SupportApiError"; }
}
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const validDate = (value: unknown) => typeof value === "string" && Number.isFinite(Date.parse(value));
const validSequence = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const validTicket = (value: unknown) => record(value) && typeof value.id === "string" && typeof value.userId === "string"
  && typeof value.subject === "string" && supportStatuses.some((status) => status === value.status)
  && supportCategories.some((category) => category === value.category) && typeof value.unread === "boolean"
  && ["uk", "pl"].includes(String(value.language)) && validDate(value.createdAt) && validDate(value.updatedAt)
  && validDate(value.lastUserMessageAt) && (value.lastSupportMessageAt === null || validDate(value.lastSupportMessageAt))
  && [value.messageSequence, value.lastUserMessageSequence, value.lastSupportMessageSequence, value.lastUserReadSequence].every(validSequence);
const validMessage = (value: unknown) => record(value) && typeof value.id === "string" && typeof value.ticketId === "string"
  && typeof value.text === "string" && typeof value.authorUserId === "string" && validDate(value.createdAt)
  && ["user", "support"].includes(String(value.authorType)) && validSequence(value.sequence);
const validResponse = (path: string, method: string, value: unknown) => {
  if (!record(value)) return false;
  const route = path.split("?")[0] ?? "";
  if (method === "GET" && route.endsWith("/tickets")) {
    if (!Array.isArray(value.items) || !value.items.every(validTicket) || !(value.nextCursor === null || typeof value.nextCursor === "string")) return false;
    if (route.startsWith("/admin/")) {
      if (!record(value.counters)) return false;
      const counters = new Map(Object.entries(value.counters));
      return supportStatuses.every((status) => validSequence(counters.get(status)));
    }
    return true;
  }
  if (!validTicket(value.ticket)) return false;
  if (method === "GET" || route.endsWith("/tickets")) return Array.isArray(value.messages) && value.messages.every(validMessage);
  if (route.endsWith("/messages")) return validMessage(value.message);
  return true;
};
const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  try {
    const { data } = await requestRemote<T>(path, { ...init, cache: "no-store" }, { requireAuth: true });
    if (!validResponse(path, init.method ?? "GET", data)) throw new SupportApiError("SUPPORT_RESPONSE_INVALID", 502);
    return data;
  } catch (error) {
    if (init.signal?.aborted) throw new DOMException("Aborted", "AbortError");
    if (error instanceof RemoteRequestError || error instanceof AuthApiError) throw new SupportApiError(error.code, error.status ?? 0);
    throw error;
  }
};
const prefix = (admin: boolean) => admin ? "/admin/support/tickets" : "/support/tickets";
const list = (admin: boolean, values: SupportListQuery = {}, signal?: AbortSignal) => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== "") query.set(key, String(value));
  return request<SupportTicketPage>(`${prefix(admin)}?${query}`, { signal });
};
const thread = (admin: boolean, id: string, beforeSequence?: number, signal?: AbortSignal) => request<SupportThread>(
  `${prefix(admin)}/${encodeURIComponent(id)}${beforeSequence ? `?beforeSequence=${beforeSequence}` : ""}`, { signal });
const reply = (admin: boolean, id: string, message: string, clientRequestId: string, signal?: AbortSignal) => request<{ ticket: SupportTicket; message: SupportMessage }>(
  `${prefix(admin)}/${encodeURIComponent(id)}/messages`, { method: "POST", body: JSON.stringify({ message, clientRequestId }), signal });

export const createSupportTicket = (input: CreateSupportTicketInput, signal?: AbortSignal) => request<{ ticket: SupportTicket; messages: SupportMessage[] }>(
  prefix(false), { method: "POST", body: JSON.stringify(input), signal });
export const listMySupportTickets = (query?: SupportListQuery, signal?: AbortSignal) => list(false, query, signal);
export const getMySupportTicket = (id: string, beforeSequence?: number, signal?: AbortSignal) => thread(false, id, beforeSequence, signal);
export const sendSupportMessage = (id: string, message: string, clientRequestId: string, signal?: AbortSignal) => reply(false, id, message, clientRequestId, signal);
export const listAdminSupportTickets = (query?: SupportListQuery, signal?: AbortSignal) => list(true, query, signal);
export const getAdminSupportTicket = (id: string, beforeSequence?: number, signal?: AbortSignal) => thread(true, id, beforeSequence, signal);
export const sendAdminSupportMessage = (id: string, message: string, clientRequestId: string, signal?: AbortSignal) => reply(true, id, message, clientRequestId, signal);
export const updateSupportTicketStatus = (id: string, status: SupportStatus, signal?: AbortSignal) => request<{ ticket: SupportTicket }>(
  `${prefix(true)}/${encodeURIComponent(id)}/status`, { method: "PATCH", body: JSON.stringify({ status }), signal });
export const markSupportTicketRead = (id: string, sequence: number, admin = false, signal?: AbortSignal) => request<{ ticket: SupportTicket }>(
  `${prefix(admin)}/${encodeURIComponent(id)}/read`, { method: "POST", body: JSON.stringify({ sequence }), signal });
