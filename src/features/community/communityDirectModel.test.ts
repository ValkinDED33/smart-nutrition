import { describe, expect, it } from "vitest";
import type { CommunityConnection, CommunityMessagesPage, DirectCommunityMessage } from "@shared/types/community";
import { CommunityRequestError } from "@shared/api/community";
import { communityArchiveRows, communityDialogs, communityPollDelay, communityRequests, flattenCommunityMessages } from "./communityDirectModel";
import { communityErrorCopy, getCommunityDirectCopy } from "./communityDirectCopy";

const message = (id: string, sequence: number): DirectCommunityMessage => ({ id, sequence, conversationId: "pair", senderId: "a", clientMessageId: id, text: id, createdAt: "2026-10-31", deleted: false });
const page = (items: DirectCommunityMessage[]): CommunityMessagesPage => ({ items, nextCursor: null, canMessage: true, actorId: "a", peerReadSequence: 0 });
const connection = (id: string, extra: Partial<CommunityConnection>): CommunityConnection => ({ id, requestId: null, peer: { userId: id, displayName: id, handle: id }, state: "none", incoming: false, blocked: false, blockedByMe: false, canMessage: false, conversationId: null, unread: 0, updatedAt: id, ...extra });

describe("confirmed community view model", () => {
  it("keeps all legacy record categories visible without fabricating live presence", () => {
    const source = { friends: [{ name: "Old contact", handle: "@old", status: "online" }],
      messages: [{ text: "Personal draft" }], roomMessages: [{ text: "Old room text" }],
      posts: [{ title: "Recipe", body: "Existing body", ingredients: ["one", "two"] }],
      comments: [{ authorName: "Old author", text: "Old comment" }],
      progressCards: [{ metricLabel: "Metric", metricValue: "Old value", caption: "Old note" }],
      reports: [{ reason: "Old report" }] };
    const before = structuredClone(source);
    const rows = communityArchiveRows(source);
    expect(rows).toHaveLength(7);
    expect(new Set(rows.map((row) => row.kind)).size).toBe(6);
    expect(rows.find((row) => row.kind === "comments")?.text).toBe("Old comment");
    expect(rows.find((row) => row.kind === "contacts")?.text).toBe("@old");
    expect(rows.find((row) => row.kind === "posts")?.text).toContain("one, two");
    expect(rows.find((row) => row.kind === "progress")?.text).toContain("Old value");
    expect(JSON.stringify(rows)).not.toContain("online");
    expect(source).toEqual(before);
  });
  it("ignores malformed archive rows without inventing default activity", () => {
    expect(communityArchiveRows(null)).toEqual([]);
    expect(communityArchiveRows({ friends: [null, "invalid", []], comments: "invalid" })).toEqual([]);
  });
  it("deduplicates overlapping history pages and orders by server sequence", () => {
    expect(flattenCommunityMessages([page([message("b", 2), message("a", 1)]), page([message("a", 1)])]).map((item) => item.id)).toEqual(["a", "b"]);
  });
  it("keeps requests separate from real conversations and blocked contacts recoverable", () => {
    const items = [connection("a", { state: "pending", incoming: true }), connection("b", { state: "accepted", conversationId: "b" }), connection("c", { state: "removed", blockedByMe: true })];
    expect(communityDialogs(items).map((item) => item.id)).toEqual(["b"]);
    expect(communityRequests(items).map((item) => item.id)).toEqual(["a", "c"]);
  });
  it("backs off polling failures with a bounded interval", () => {
    expect(communityPollDelay(0)).toBe(5000);
    expect(communityPollDelay(1)).toBe(10_000);
    expect(communityPollDelay(20)).toBe(60_000);
  });
  it.each(["uk", "pl", "en"] as const)("does not expose server error text in %s", (language) => {
    const labels = getCommunityDirectCopy(language);
    expect(communityErrorCopy(new Error("private database text"), labels)).toBe(labels.saveFailed);
    expect(communityErrorCopy(new CommunityRequestError("COMMUNITY_HANDLE_TAKEN", 409), labels)).toBe(labels.handleTaken);
    expect(communityErrorCopy(new CommunityRequestError("private value", 403), labels)).toBe(labels.forbidden);
  });
});
