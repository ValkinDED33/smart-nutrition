// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSupportTicket, getAdminSupportTicket, getMySupportTicket, listAdminSupportTickets, listMySupportTickets,
  markSupportTicketRead, sendAdminSupportMessage, sendSupportMessage, updateSupportTicketStatus } from "@shared/api/support";
import type { SupportThread, SupportTicket } from "@shared/types/support";
import { SupportCard } from "./SupportCard";
import { AdminSupportPanel } from "./AdminSupportPanel";
import { getSupportCopy } from "./supportCopy";
import { AdminCenterCard } from "@features/platform/AdminCenterCard";
import { getPlatformAccessOverview } from "@shared/api/platform";

vi.mock("react-redux", () => ({ useSelector: (selector: (state: unknown) => unknown) => selector({ auth: { user: { id: "owner-a", name: "QA Owner", role: "OWNER" } } }) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "pl" }) }));
vi.mock("@features/assistant/EcosystemPulse", () => ({ EcosystemPulse: () => null }));
vi.mock("@features/platform/AdminReportsPanel", () => ({ AdminReportsPanel: () => <div>Reports fixture</div> }));
vi.mock("@shared/api/platform", async (original) => ({ ...await original<typeof import("@shared/api/platform")>(), getPlatformAccessOverview: vi.fn() }));

vi.mock("@shared/api/support", async (original) => ({ ...await original<typeof import("@shared/api/support")>(),
  createSupportTicket: vi.fn(), getMySupportTicket: vi.fn(), getAdminSupportTicket: vi.fn(),
  listMySupportTickets: vi.fn(), listAdminSupportTickets: vi.fn(), markSupportTicketRead: vi.fn(),
  sendSupportMessage: vi.fn(), sendAdminSupportMessage: vi.fn(), updateSupportTicketStatus: vi.fn(),
}));
const CREATED_AT = "2026-11-14T10:00:00.000Z";
const INITIAL_MESSAGE = "The scanner does not open.";
const ticket: SupportTicket = { id: "support-fixture", userId: "user-a", subject: "Scanner issue", language: "uk", category: "bug", status: "new",
  createdAt: CREATED_AT, updatedAt: CREATED_AT, lastUserMessageAt: CREATED_AT,
  lastSupportMessageAt: null, messageSequence: 1, lastUserMessageSequence: 1, lastSupportMessageSequence: 0,
  lastUserReadSequence: 1, unread: false, userEmail: "user-a@example.test", userName: "QA User", clientContext: null };
const thread: SupportThread = { ticket, messages: [{ id: "message-a", ticketId: ticket.id, authorUserId: "user-a", authorType: "user",
  text: INITIAL_MESSAGE, createdAt: ticket.createdAt, sequence: 1 }], nextBeforeSequence: null };
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  vi.mocked(listMySupportTickets).mockResolvedValue({ items: [], nextCursor: null });
  vi.mocked(listAdminSupportTickets).mockResolvedValue({ items: [ticket], nextCursor: null,
    counters: { new: 1, in_progress: 0, waiting_for_user: 0, resolved: 0, closed: 0 } });
  vi.mocked(getMySupportTicket).mockResolvedValue(thread); vi.mocked(getAdminSupportTicket).mockResolvedValue(thread);
  vi.mocked(markSupportTicketRead).mockResolvedValue({ ticket });
  vi.mocked(createSupportTicket).mockResolvedValue({ ticket, messages: thread.messages });
  vi.mocked(sendSupportMessage).mockResolvedValue({ ticket, message: thread.messages[0]! });
  vi.mocked(sendAdminSupportMessage).mockResolvedValue({ ticket, message: thread.messages[0]! });
  vi.mocked(updateSupportTicketStatus).mockResolvedValue({ ticket: { ...ticket, status: "resolved" } });
  vi.mocked(getPlatformAccessOverview).mockResolvedValue({ role: "OWNER", twoFactorEnabled: false, twoFactorRequired: true,
    permissions: { moderateContent: false, reviewReports: true, reviewCatalog: false, manageModerators: false,
      manageAdmins: false, banUsers: false, manageSystem: false, viewAuditLogs: false, accessAdminCenter: true } });
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.resetAllMocks(); vi.unstubAllGlobals();
});
const render = async (element: ReactNode) => { await act(async () => root.render(element)); };
const button = (label: string) => {
  const result = Array.from(document.querySelectorAll<HTMLButtonElement>("button"))
    .find((element) => element.textContent?.trim() === label || element.getAttribute("aria-label") === label);
  if (!result) throw new Error(`Button not found: ${label}`);
  return result;
};
const click = async (element: Element) => { await act(async () => element.dispatchEvent(new MouseEvent("click", { bubbles: true }))); };
const input = async (label: string, value: string) => {
  const fieldLabel = Array.from(document.querySelectorAll("label")).find((element) => element.textContent?.startsWith(label));
  const field = document.getElementById(fieldLabel?.getAttribute("for") ?? "") as HTMLInputElement | HTMLTextAreaElement | null;
  if (!field) throw new Error(`Field not found: ${label}`);
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const submit = async () => {
  const form = document.querySelector<HTMLFormElement>('[role="dialog"] form');
  if (!form) throw new Error("Support form not found");
  await act(async () => form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
};

describe("Support interactive UI (in-memory DOM, not browser/device acceptance)", () => {
  it.each(["uk", "pl"] as const)("renders the profile card and opens the localized form (%s)", async (language) => {
    const copy = getSupportCopy(language);
    await render(<SupportCard ownerId="user-a" language={language} />);
    expect(document.body.textContent).toContain(copy.title);
    expect(document.body.textContent).toContain(copy.intro);
    await click(button(copy.write));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.body.textContent).toContain(copy.subject);
    expect(document.body.textContent).toContain(copy.message);
    expect(document.querySelector('input[type="email"]')).toBeNull();
  });
  it("validates before sending and replaces the form only after backend-confirmed success", async () => {
    const copy = getSupportCopy("uk");
    await render(<SupportCard ownerId="user-a" language="uk" />); await click(button(copy.write));
    await submit();
    expect(createSupportTicket).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(copy.subjectError);
    expect(document.body.textContent).toContain(copy.messageError);
    await input(copy.subject, "  Scanner issue  "); await input(copy.message, "  The scanner does not open.  ");
    await submit();
    expect(createSupportTicket).toHaveBeenCalledWith(expect.objectContaining({ expectedUserId: "user-a", subject: ticket.subject,
      message: INITIAL_MESSAGE, category: "bug", language: "uk", clientRequestId: expect.any(String) }), expect.any(AbortSignal));
    expect(document.body.textContent).toContain(copy.success);
    expect(document.querySelector('[role="dialog"] input[maxlength="120"]')).toBeNull();
    expect(document.querySelector('[role="log"]')?.textContent).toContain(thread.messages[0]!.text);
  });
  it("keeps the user's draft and does not claim success after a failed submission", async () => {
    const copy = getSupportCopy("pl"); vi.mocked(createSupportTicket).mockRejectedValue(new Error("Network unavailable"));
    await render(<SupportCard ownerId="user-a" language="pl" />); await click(button(copy.write));
    await input(copy.subject, ticket.subject); await input(copy.message, "A message that must be retained."); await submit();
    expect(document.body.textContent).not.toContain(copy.success);
    expect(document.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("A message that must be retained.");
    expect(button(copy.send).disabled).toBe(false);
  });
  it("opens an existing ticket, acknowledges read messages and sends a user reply", async () => {
    const copy = getSupportCopy("uk"); vi.mocked(listMySupportTickets).mockResolvedValue({ items: [ticket], nextCursor: null });
    await render(<SupportCard ownerId="user-a" language="uk" />); await click(buttonContaining(ticket.subject));
    expect(document.body.textContent).not.toContain(ticket.id);
    expect(getMySupportTicket).toHaveBeenCalledWith(ticket.id, undefined, expect.any(AbortSignal));
    expect(markSupportTicketRead).toHaveBeenCalledWith(ticket.id, 1, false, expect.any(AbortSignal));
    await input(copy.reply, "A new answer from the user."); await submit();
    expect(sendSupportMessage).toHaveBeenCalledWith(ticket.id, "A new answer from the user.", expect.any(String), expect.any(AbortSignal));
  });
  it("lists admin tickets, replies through the admin API and changes status", async () => {
    const copy = getSupportCopy("pl");
    await render(<AdminSupportPanel ownerId="owner-a" language="pl" />);
    expect(document.body.textContent).toContain(copy.statuses.new);
    await click(buttonContaining(ticket.subject));
    expect(document.body.textContent).toContain(ticket.userEmail);
    expect(document.body.textContent).toContain(`#${ticket.id}`);
    await input(copy.reply, "Odpowiedź zespołu wsparcia."); await submit();
    expect(sendAdminSupportMessage).toHaveBeenCalledWith(ticket.id, "Odpowiedź zespołu wsparcia.", expect.any(String), expect.any(AbortSignal));
    const dialog = document.querySelector('[role="dialog"]')!;
    const combo = dialog.querySelector('[role="combobox"]')!;
    await act(async () => combo.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
    const option = Array.from(document.querySelectorAll('[role="option"]')).find((element) => element.textContent === copy.statuses.resolved);
    expect(option).toBeTruthy(); await click(option!);
    expect(updateSupportTicketStatus).toHaveBeenCalledWith(ticket.id, "resolved", expect.any(AbortSignal));
  });
  it("offers a separate support tab in the real Admin Center", async () => {
    await render(<AdminCenterCard />);
    const tab = Array.from(document.querySelectorAll('[role="tab"]')).find((element) => element.textContent === "Wsparcie");
    expect(tab).toBeTruthy();
    await click(tab!);
    await act(async () => vi.dynamicImportSettled());
    expect(listAdminSupportTickets).toHaveBeenCalled();
    expect(document.body.textContent).toContain(ticket.subject);
  });
  it("renders message HTML as text and keeps a closed ticket read-only", async () => {
    const copy = getSupportCopy("uk"), closed = { ...ticket, status: "closed" as const };
    vi.mocked(listMySupportTickets).mockResolvedValue({ items: [closed], nextCursor: null });
    vi.mocked(getMySupportTicket).mockResolvedValue({ ...thread, ticket: closed,
      messages: [{ ...thread.messages[0]!, text: '<img src=x onerror="alert(1)">' }] });
    vi.mocked(markSupportTicketRead).mockResolvedValue({ ticket: closed });
    await render(<SupportCard ownerId="user-a" language="uk" />); await click(buttonContaining(ticket.subject));
    expect(document.querySelector('[role="log"] img')).toBeNull();
    expect(document.querySelector('[role="log"]')?.textContent).toContain("<img");
    expect(document.body.textContent).toContain(copy.closed);
    expect(document.querySelector('[role="dialog"] form')).toBeNull();
  });
});
const buttonContaining = (text: string) => {
  const result = Array.from(document.querySelectorAll('[role="button"], button')).find((element) => element.textContent?.includes(text));
  if (!result) throw new Error("Ticket button not found");
  return result;
};
