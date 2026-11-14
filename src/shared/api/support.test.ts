import { afterEach, describe, expect, it, vi } from "vitest";
import { RemoteRequestError, requestRemote } from "./authRemote";
import { createSupportTicket, getAdminSupportTicket, getMySupportTicket, listAdminSupportTickets, listMySupportTickets,
  markSupportTicketRead, sendAdminSupportMessage, sendSupportMessage, updateSupportTicketStatus } from "./support";

vi.mock("./authRemote", async (original) => ({ ...await original<typeof import("./authRemote")>(), requestRemote: vi.fn() }));
const CREATED_AT = "2026-11-14T10:00:00.000Z";
const ticket = { id: "ticket-a", userId: "user-a", subject: "Subject", category: "bug", status: "new", unread: false, language: "uk",
  createdAt: CREATED_AT, updatedAt: CREATED_AT, lastUserMessageAt: CREATED_AT,
  lastSupportMessageAt: null, messageSequence: 1, lastUserMessageSequence: 1, lastSupportMessageSequence: 0, lastUserReadSequence: 1 };
const message = { id: "message-a", ticketId: ticket.id, authorType: "user", authorUserId: "user-a", text: "Long enough message", sequence: 1, createdAt: ticket.createdAt };
const mocked = vi.mocked(requestRemote);
afterEach(() => vi.resetAllMocks());

describe("Support canonical shared API", () => {
  it("submits without manual account identity fields through requestRemote", async () => {
    const data = { ticket, messages: [message] }; mocked.mockResolvedValue({ data, baseUrl: "https://api.example.test/api" });
    const input = { expectedUserId: "user-a", category: "bug" as const, subject: "Subject", message: "Long enough message",
      language: "uk" as const, clientRequestId: "request-123", sourcePath: "/profile", clientContext: null };
    expect(await createSupportTicket(input)).toEqual(data);
    expect(mocked).toHaveBeenCalledWith("/support/tickets", expect.objectContaining({ method: "POST", cache: "no-store", body: JSON.stringify(input) }), { requireAuth: true });
    expect(input).not.toHaveProperty("email"); expect(input).not.toHaveProperty("name"); expect(input).not.toHaveProperty("userId");
  });
  it("uses separate authenticated user/admin list and thread endpoints", async () => {
    mocked.mockResolvedValue({ data: { items: [ticket], nextCursor: null,
      counters: { new: 1, in_progress: 0, waiting_for_user: 0, resolved: 0, closed: 0 } }, baseUrl: "test" });
    await listMySupportTickets(); await listAdminSupportTickets({ status: "new", search: "email@example.test" });
    expect(mocked.mock.calls[0]?.[0]).toBe("/support/tickets?");
    expect(mocked.mock.calls[1]?.[0]).toContain("/admin/support/tickets?status=new&search=email%40example.test");
    mocked.mockResolvedValue({ data: { ticket, messages: [message], nextBeforeSequence: null }, baseUrl: "test" });
    await getMySupportTicket("ticket/a"); await getAdminSupportTicket(ticket.id, 10);
    expect(mocked.mock.calls[2]?.[0]).toBe("/support/tickets/ticket%2Fa");
    expect(mocked.mock.calls[3]?.[0]).toBe("/admin/support/tickets/ticket-a?beforeSequence=10");
  });
  it("uses canonical reply, status and explicit read operations", async () => {
    mocked.mockResolvedValue({ data: { ticket, message }, baseUrl: "test" });
    await sendSupportMessage(ticket.id, message.text, "request-123");
    await sendAdminSupportMessage(ticket.id, message.text, "request-456");
    expect(mocked.mock.calls[0]?.[0]).toBe("/support/tickets/ticket-a/messages");
    expect(mocked.mock.calls[1]?.[0]).toBe("/admin/support/tickets/ticket-a/messages");
    mocked.mockResolvedValue({ data: { ticket }, baseUrl: "test" });
    await updateSupportTicketStatus(ticket.id, "resolved"); await markSupportTicketRead(ticket.id, 2);
    expect(mocked.mock.calls[2]?.[1]).toMatchObject({ method: "PATCH", body: JSON.stringify({ status: "resolved" }) });
    expect(mocked.mock.calls[3]?.[0]).toBe("/support/tickets/ticket-a/read");
  });
  it("does not accept malformed success payloads or expose server exception text", async () => {
    mocked.mockResolvedValue({ data: {}, baseUrl: "test" });
    await expect(listMySupportTickets()).rejects.toMatchObject({ code: "SUPPORT_RESPONSE_INVALID" });
    mocked.mockRejectedValue(new RemoteRequestError({ code: "SUPPORT_UNAVAILABLE", status: 503, message: "private DB exception" }));
    await expect(getMySupportTicket(ticket.id)).rejects.toMatchObject({ message: "SUPPORT_UNAVAILABLE", status: 503 });
    const controller = new AbortController(); controller.abort();
    await expect(listMySupportTickets(undefined, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
