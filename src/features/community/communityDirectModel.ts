import type { CommunityConnection, CommunityMessagesPage } from "@shared/types/community";

export const flattenCommunityMessages = (pages: CommunityMessagesPage[]) => {
  const items = new Map(pages.flatMap((page) => page.items).map((message) => [message.id, message]));
  return [...items.values()].sort((a, b) => a.sequence - b.sequence);
};

export const communityDialogs = (items: CommunityConnection[]) => items.filter((item) => item.conversationId)
  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

export const communityRequests = (items: CommunityConnection[]) => items.filter((item) => item.state === "pending" || item.blockedByMe);

export const communityPollDelay = (failureCount: number) => failureCount ? Math.min(5000 * 2 ** Math.min(failureCount, 4), 60_000) : 5000;

export const newCommunityClientId = () => crypto.randomUUID();

export type CommunityArchiveKind = "messages" | "contacts" | "posts" | "comments" | "progress" | "reports";
type CommunityArchiveRow = { id: string; kind: CommunityArchiveKind; title: string; text: string };

export const communityArchiveRows = (value: unknown): CommunityArchiveRow[] => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const data = value as Record<string, unknown>;
  const rows = (input: unknown) => Array.isArray(input)
    ? input.filter((row): row is Record<string, unknown> => Boolean(row && typeof row === "object" && !Array.isArray(row))) : [];
  const text = (input: unknown) => typeof input === "string" ? input : "";
  const group = (kind: CommunityArchiveKind, input: unknown): CommunityArchiveRow[] => rows(input).map((row, index) => ({
    id: `${kind}-${index}`, kind,
    title: text(row.title) || text(row.authorName) || text(row.name) || text(row.metricLabel),
    text: [text(row.text) || text(row.body) || text(row.caption) || text(row.reason) || text(row.handle),
      text(row.metricValue), Array.isArray(row.ingredients) ? row.ingredients.filter((item): item is string => typeof item === "string").join(", ") : ""]
      .filter(Boolean).join("\n"),
  }));
  return [
    ...group("messages", [...rows(data.messages), ...rows(data.roomMessages)]),
    ...group("contacts", data.friends), ...group("posts", data.posts), ...group("comments", data.comments),
    ...group("progress", data.progressCards), ...group("reports", data.reports),
  ];
};
