import { describe, expect, it } from "vitest";
import { createRateLimiters } from "./rateLimits.mjs";

const makeLimiters = () => createRateLimiters({
  redisCache: { enabled: false }, getClientAddress: () => "same-ip",
  serverConfig: { requestLimitMax: 100, requestLimitWindowMs: 60_000,
    aiRateLimitMax: 10, aiRateLimitWindowMs: 60_000,
    authRateLimitWindowMs: 60_000, authRateLimits: { login: 5 } },
});
describe("community rate limits", () => {
  it("limits discovery by authenticated user rather than sharing only an IP bucket", async () => {
    const { consumeCommunityRateLimit: consume } = makeLimiters();
    for (let i = 0; i < 30; i++) expect((await consume("a", "/api/community/people", "GET")).allowed).toBe(true);
    expect((await consume("a", "/api/community/people", "GET")).allowed).toBe(false);
    expect((await consume("b", "/api/community/people", "GET")).allowed).toBe(true);
  });
  it("separates friend requests, reports and message writes without throttling read polling", async () => {
    const { consumeCommunityRateLimit: consume } = makeLimiters();
    for (let i = 0; i < 10; i++) await consume("a", "/api/community/requests", "POST");
    expect((await consume("a", "/api/community/requests", "POST")).allowed).toBe(false);
    expect((await consume("a", "/api/community/conversations/id/messages", "POST")).allowed).toBe(true);
    expect(await consume("a", "/api/community/conversations/id/messages", "GET")).toBeNull();
    expect(await consume("a", "/api/profile-state", "PUT")).toBeNull();
    for (let i = 0; i < 5; i++) await consume("a", "/api/community/reports", "POST");
    expect((await consume("a", "/api/community/reports", "POST")).allowed).toBe(false);
  });
});

describe("support rate limits", () => {
  it("separates ticket creation, replies, account identities and unrelated routes", async () => {
    const { consumeSupportRateLimit: consume } = makeLimiters();
    for (let index = 0; index < 5; index++) expect((await consume("a", "/api/support/tickets", "POST")).allowed).toBe(true);
    expect((await consume("a", "/api/support/tickets", "POST")).allowed).toBe(false);
    expect((await consume("b", "/api/support/tickets", "POST")).allowed).toBe(true);
    for (let index = 0; index < 30; index++) expect((await consume("a", "/api/support/tickets/id/messages", "POST")).allowed).toBe(true);
    expect((await consume("a", "/api/support/tickets/id/messages", "POST")).allowed).toBe(false);
    expect(await consume("a", "/api/support/tickets", "GET")).toBeNull();
    expect(await consume("a", "/api/community/requests", "POST")).toBeNull();
  });
});
