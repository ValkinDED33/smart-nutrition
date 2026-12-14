// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createEmptyNutrients } from "@domain/meal/nutrients";
import type { CatalogProductItem, CatalogSubmissionResponse } from "@shared/types/platform";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";
import { CatalogContributionCard } from "./CatalogContributionCard";

const fixture = vi.hoisted(() => ({ own: vi.fn(), duplicates: vi.fn(), submit: vi.fn() }));
vi.mock("@shared/api/platform", () => ({ listOwnCatalogSubmissions: fixture.own, findCatalogDuplicateCandidates: fixture.duplicates, submitCatalogSubmission: fixture.submit }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: "en" }) }));

const OWNER = "contribution-owner";
const OTHER = "contribution-other";
const NAME = "QA oats";
const SUBMIT = "Send for moderation";
const RETRY = "Try again";
const ACCEPTED = "Shared catalog accepted the product for moderation.";
const ERROR = "Private storage error";
const WORKING_NAME = "New working dish";
const CURRENT_SUGGESTION = "Current suggestion";
const EXISTING_FOOD = "Existing food";
const fieldLabels = ["Name", "Calories", "Protein", "Fat", "Carbs"];
const item = (id = "own-product", name = NAME): CatalogProductItem => ({ id, name, ownerUserId: OWNER, source: "Manual", unit: "g",
  status: "pending", nutrients: createEmptyNutrients(), version: 1, createdAt: "2026-12-14T12:00:00.000Z", updatedAt: "2026-12-14T12:00:00.000Z",
  approvedAt: null, approvedByUserId: null, rejectionReason: null });
const receipt = (): CatalogSubmissionResponse => ({ item: item(), acknowledgedRequestId: "component-test-receipt", possibleDuplicates: [] });
const deferred = <T,>() => {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
let root: Root, container: HTMLDivElement, client: QueryClient, mount: number;
const store = (id = OWNER) => configureStore({ reducer: { auth: () => ({ user: { id } }) } });
const button = (label: string) => {
  const found = [...container.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent?.trim() === label);
  if (!found) throw new Error(`Missing catalog action: ${label}`);
  return found;
};
const input = (label: string) => {
  const node = [...container.querySelectorAll<HTMLLabelElement>("label")].find((entry) => entry.textContent === label);
  const result = node && document.getElementById(node.htmlFor);
  if (!(result instanceof HTMLInputElement)) throw new Error(`Missing catalog input: ${label}`);
  return result;
};
const fill = (label: string, value: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input(label), value);
  input(label).dispatchEvent(new Event("input", { bubbles: true }));
});
const render = (id = OWNER, replace = false) => act(async () => root.render(<Provider store={store(id)}><QueryClientProvider client={client}>
  <CatalogContributionCard key={replace ? ++mount : mount} />
</QueryClientProvider></Provider>));
const prepare = async () => {
  await render();
  for (const [label, value] of fieldLabels.map((label, index) => [label, index === 0 ? NAME : "100"])) await fill(label!, value!);
};
const click = (label: string) => act(async () => button(label).click());

beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); setCachedRemoteStateOwner(OWNER); mount = 1;
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.own.mockResolvedValue([]); fixture.duplicates.mockResolvedValue([]); fixture.submit.mockResolvedValue(receipt());
});
afterEach(async () => {
  await act(async () => root.unmount()); client.clear(); container.remove();
  setCachedRemoteStateOwner(null); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("catalog contribution belongs to its originating form/session", () => {
  it("locks two submit clicks synchronously and waits for confirmation", async () => {
    await prepare(); const pending = deferred<CatalogSubmissionResponse>(); fixture.submit.mockReturnValue(pending.promise);
    const send = button(SUBMIT); await act(async () => { send.click(); send.click(); });
    expect(fixture.submit).toHaveBeenCalledOnce(); expect(container.textContent).not.toContain(ACCEPTED);
    await act(async () => pending.resolve(receipt())); expect(container.textContent).toContain(ACCEPTED);
  });
  it.each(["other-account", "same-account-relogin"])("refuses an old prepared form after %s", async (transition) => {
    await prepare(); setCachedRemoteStateOwner(null); setCachedRemoteStateOwner(transition === "other-account" ? OTHER : OWNER);
    await click(SUBMIT); expect(fixture.submit).not.toHaveBeenCalled();
  });
  it("passes the captured owner to reads and writes", async () => {
    await prepare(); await click(SUBMIT);
    expect(fixture.own.mock.calls[0]![0]).toMatchObject({ ownerUserId: OWNER, epoch: expect.any(Number) });
    expect(fixture.submit.mock.calls[0]![1]).toMatchObject({ ownerUserId: OWNER, epoch: expect.any(Number) });
  });
  it("retains newer working values when an older submission succeeds", async () => {
    await prepare(); const pending = deferred<CatalogSubmissionResponse>(); fixture.submit.mockReturnValueOnce(pending.promise); await click(SUBMIT);
    await fill("Name", WORKING_NAME); await fill("Calories", "175");
    await act(async () => pending.resolve(receipt()));
    expect(input("Name").value).toBe(WORKING_NAME); expect(input("Calories").value).toBe("175");
    expect(fixture.submit.mock.calls[0]![0]).toMatchObject({ name: NAME, calories: 100 });
  });
  it("retries the frozen failed payload once without clearing newer edits", async () => {
    await prepare(); fixture.submit.mockRejectedValueOnce(new Error(ERROR)); await click(SUBMIT);
    const payload = fixture.submit.mock.calls[0]![0]; expect(container.textContent).not.toContain(ERROR);
    expect(payload.requestId).toEqual(expect.any(String)); expect(payload.requestId.length).toBeGreaterThan(0);
    await fill("Name", WORKING_NAME); const pending = deferred<CatalogSubmissionResponse>(); fixture.submit.mockReturnValueOnce(pending.promise);
    const retry = button(RETRY); await act(async () => { retry.click(); retry.click(); });
    expect(fixture.submit).toHaveBeenCalledTimes(2); expect(fixture.submit.mock.calls[1]![0]).toBe(payload);
    await act(async () => pending.resolve(receipt())); expect(input("Name").value).toBe(WORKING_NAME);
  });
  it("keeps the same request when the unchanged form is submitted again after an uncertain failure", async () => {
    await prepare(); fixture.submit.mockRejectedValueOnce(new Error(ERROR)); await click(SUBMIT);
    const original = fixture.submit.mock.calls[0]![0]; await click(SUBMIT);
    expect(fixture.submit.mock.calls[1]![0]).toBe(original);
  });
  it("allocates a distinct request only for a newly edited form", async () => {
    await prepare(); fixture.submit.mockRejectedValueOnce(new Error(ERROR)); await click(SUBMIT);
    const original = fixture.submit.mock.calls[0]![0]; await fill("Name", WORKING_NAME); await click(SUBMIT);
    expect(fixture.submit.mock.calls[1]![0].requestId).not.toBe(original.requestId);
  });
  it("does not replay a failed payload under another account", async () => {
    await prepare(); fixture.submit.mockRejectedValueOnce(new Error(ERROR)); await click(SUBMIT);
    setCachedRemoteStateOwner(OTHER); await click(RETRY); expect(fixture.submit).toHaveBeenCalledOnce();
  });
  it.each(["success", "failure"])("ignores a late %s after the originating session changed", async (outcome) => {
    await prepare(); const pending = deferred<CatalogSubmissionResponse>(); fixture.submit.mockReturnValueOnce(pending.promise); await click(SUBMIT);
    setCachedRemoteStateOwner(OTHER); await render(OTHER);
    await act(async () => outcome === "success" ? pending.resolve(receipt()) : pending.reject(new Error(ERROR)));
    expect(container.textContent).toBe("");
  });
  it("does not show an old account's late private submissions in the replacement view", async () => {
    const pending = deferred<CatalogProductItem[]>(); fixture.own.mockReturnValueOnce(pending.promise); await render();
    setCachedRemoteStateOwner(OTHER); await render(OTHER, true); await act(async () => pending.resolve([item("private", "Private old submission")]));
    expect(container.textContent).not.toContain("Private old submission");
  });
  it("does not reset a replacement form after an unmounted submission resolves", async () => {
    await prepare(); const pending = deferred<CatalogSubmissionResponse>(); fixture.submit.mockReturnValueOnce(pending.promise); await click(SUBMIT);
    await render(OWNER, true); await fill("Name", "Replacement draft"); await act(async () => pending.resolve(receipt()));
    expect(input("Name").value).toBe("Replacement draft"); expect(container.textContent).not.toContain(ACCEPTED);
  });
  it("keeps accepted status when the follow-up submissions read fails", async () => {
    await prepare(); fixture.own.mockRejectedValue(new Error(ERROR)); await click(SUBMIT);
    expect(container.textContent).toContain(ACCEPTED); expect(fixture.submit).toHaveBeenCalledOnce(); expect(container.textContent).not.toContain(ERROR);
  });
  it("retries a failed submissions read without creating a product", async () => {
    fixture.own.mockRejectedValueOnce(new Error(ERROR)); await render();
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain("Your submissions could not be loaded.")));
    await click(RETRY); expect(fixture.own).toHaveBeenCalledTimes(2); expect(fixture.submit).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain(ERROR);
  });
  it("makes a failed duplicate lookup recoverable without fake empty/success feedback", async () => {
    vi.useFakeTimers(); fixture.duplicates.mockRejectedValueOnce(new Error(ERROR)); await render();
    await fill("Name", "Lookup recovery"); await act(async () => vi.advanceTimersByTimeAsync(300));
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain("Possible duplicates could not be checked.")));
    fixture.duplicates.mockResolvedValue([item("candidate", EXISTING_FOOD)]); await click(RETRY);
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain(EXISTING_FOOD)));
    expect(fixture.submit).not.toHaveBeenCalled(); expect(container.textContent).not.toContain(ERROR);
  });
  it("cannot let an older duplicate search replace newer query results", async () => {
    vi.useFakeTimers(); await render(); const old = deferred<CatalogProductItem[]>(); fixture.duplicates.mockReturnValueOnce(old.promise);
    await fill("Name", "First search"); await act(async () => vi.advanceTimersByTimeAsync(300));
    fixture.duplicates.mockResolvedValue([item("new", CURRENT_SUGGESTION)]); await fill("Name", "Second search");
    await act(async () => vi.advanceTimersByTimeAsync(300));
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain(CURRENT_SUGGESTION)));
    await act(async () => old.resolve([item("old", "Obsolete suggestion")]));
    expect(container.textContent).toContain(CURRENT_SUGGESTION); expect(container.textContent).not.toContain("Obsolete suggestion");
    expect(fixture.duplicates.mock.calls[0]![1]).toMatchObject({ ownerUserId: OWNER });
  });
  it("hides results immediately when the lookup becomes too short", async () => {
    vi.useFakeTimers(); fixture.duplicates.mockResolvedValue([item("candidate", EXISTING_FOOD)]); await render();
    await fill("Name", "Food lookup"); await act(async () => vi.advanceTimersByTimeAsync(300));
    await act(async () => vi.waitFor(() => expect(container.textContent).toContain(EXISTING_FOOD))); await fill("Name", "F");
    expect(container.textContent).not.toContain(EXISTING_FOOD);
  });
});
