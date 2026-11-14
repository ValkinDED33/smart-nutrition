export const supportCategories = ["bug", "account", "ai", "nutrition", "payment", "suggestion", "other"] as const;
export const supportStatuses = ["new", "in_progress", "waiting_for_user", "resolved", "closed"] as const;
export type SupportCategory = typeof supportCategories[number];
export type SupportStatus = typeof supportStatuses[number];
export type SupportLanguage = "uk" | "pl";
export interface SupportClientContext { userAgent: string | null; platform: string | null; screen: string | null }
export interface SupportTicket {
  id: string; userId: string; language: SupportLanguage; category: SupportCategory; subject: string; status: SupportStatus;
  createdAt: string; updatedAt: string; lastUserMessageAt: string; lastSupportMessageAt: string | null;
  messageSequence: number; lastUserMessageSequence: number; lastSupportMessageSequence: number;
  lastUserReadSequence: number; lastSupportReadSequence?: number; unread: boolean;
  userEmail?: string; userName?: string; sourcePath?: string | null; clientContext?: SupportClientContext | null;
}
export interface SupportMessage {
  id: string; ticketId: string; authorType: "user" | "support"; authorUserId: string;
  text: string; createdAt: string; sequence: number;
}
export interface SupportTicketPage { items: SupportTicket[]; nextCursor: string | null; counters?: Record<SupportStatus, number> }
export interface SupportThread { ticket: SupportTicket; messages: SupportMessage[]; nextBeforeSequence: number | null }
export interface SupportTicketDraft { category: SupportCategory; subject: string; message: string }
export interface CreateSupportTicketInput extends SupportTicketDraft {
  expectedUserId: string;
  language: SupportLanguage; sourcePath: string | null; clientContext: SupportClientContext | null; clientRequestId: string;
}
export interface SupportListQuery { status?: SupportStatus; category?: SupportCategory; search?: string; cursor?: string; limit?: number }
