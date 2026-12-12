import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appEntryDestinations, createAppEntryHref, getPendingAppDestinationPath, rememberAppDestination, takeAppDestinationAfterOnboarding } from "./authDestination";
import { getClientStorageItem, PENDING_APP_DESTINATION_KEY, PENDING_PARTNER_INVITE_KEY, removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";

beforeEach(() => vi.spyOn(Date, "now").mockReturnValue(10_000_000));
afterEach(() => {
  removeClientStorageItem(PENDING_APP_DESTINATION_KEY);
  removeClientStorageItem(PENDING_PARTNER_INVITE_KEY);
  vi.restoreAllMocks();
});

describe("public entry navigation", () => {
  it.each(Object.values(appEntryDestinations))("resumes the exact allowlisted destination once: %s", path => {
    expect(rememberAppDestination(path)).toBe(true);
    expect(new URLSearchParams(createAppEntryHref(path).split("?").at(1)).get("continue")).toBe(path);
    expect(getPendingAppDestinationPath()).toBe(path);
    expect(takeAppDestinationAfterOnboarding(true)).toBe(path);
    expect(takeAppDestinationAfterOnboarding(true)).toBeNull();
  });
  it.each(["https://example.test", "//example.test", "/admin", "/meals?redirect=//example.test", "/meals%3Fmode=photo", "/profile#security", ""])("rejects an arbitrary redirect: %s", path => {
    expect(rememberAppDestination(path)).toBe(false);
    expect(getPendingAppDestinationPath()).toBeNull();
  });
  it("keeps the selection until backend-confirmed onboarding or Later", () => {
    rememberAppDestination(appEntryDestinations.photo);
    expect(takeAppDestinationAfterOnboarding(false)).toBeNull();
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.photo);
    expect(takeAppDestinationAfterOnboarding(true)).toBe(appEntryDestinations.photo);
  });
  it("does not displace a pending partner invitation", () => {
    rememberAppDestination(appEntryDestinations.learning);
    setClientStorageItem(PENDING_PARTNER_INVITE_KEY, "SN-ABC123");
    expect(takeAppDestinationAfterOnboarding(true)).toBeNull();
    expect(getPendingAppDestinationPath()).toBe(appEntryDestinations.learning);
    removeClientStorageItem(PENDING_PARTNER_INVITE_KEY);
    expect(takeAppDestinationAfterOnboarding(true)).toBe(appEntryDestinations.learning);
  });
  it.each(["{", "null", JSON.stringify({ path: "//example.test", createdAt: 10_000_000 }),
    JSON.stringify({ path: appEntryDestinations.photo, createdAt: 0 }),
    JSON.stringify({ path: appEntryDestinations.photo, createdAt: 11_000_000 })])("clears malformed, expired or future preferences: %s", value => {
    setClientStorageItem(PENDING_APP_DESTINATION_KEY, value);
    expect(getPendingAppDestinationPath()).toBeNull();
    expect(getClientStorageItem(PENDING_APP_DESTINATION_KEY)).toBeNull();
  });
});
