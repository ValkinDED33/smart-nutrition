// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useMealActionFeedback } from "./useMealActionFeedback";
import type { MealActionKind } from "./mealActionFeedbackModel";
import { setCachedRemoteStateOwner } from "@shared/lib/remoteStateCache";

const FIRST_ACTION = "first-action";
const SECOND_ACTION = "second-action";
const SAVED = "Confirmed by backend";
const FAILED = "Could not save";
const messages = (text: string) => Object.fromEntries(
  (["add", "edit", "delete", "repeat", "saveTemplate", "applyTemplate", "saveProduct"] as MealActionKind[])
    .map((kind) => [kind, text])
) as Record<MealActionKind, string>;
const copy = { saving: messages("Saving"), confirmed: messages(SAVED), failed: messages(FAILED), retry: "Retry" };
const deferred = () => {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
};
type Controller = ReturnType<typeof useMealActionFeedback>;
let current: Controller | null, root: Root, container: HTMLDivElement;
const Harness = () => {
  const controller = useMealActionFeedback(copy);
  useEffect(() => { current = controller; }, [controller]);
  return <output>{controller.notice?.text}</output>;
};
const api = () => {
  if (!current) throw new Error("Missing meal action controller");
  return current;
};
const run = (actionId: string, action: () => Promise<unknown>) => api().runMealAction({ actionId, kind: "add", action });
beforeEach(async () => {
  setCachedRemoteStateOwner("meal-feedback-owner");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); current = null;
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  await act(async () => root.render(<Harness />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); setCachedRemoteStateOwner(null); });

describe("canonical meal action execution and feedback lifecycle", () => {
  it.each(["another-account", "same-account-relogin"])("does not replay an old retry after %s", async (ownerChange) => {
    const write = vi.fn(async () => { throw new Error("Synthetic outage"); });
    await act(async () => { await run(FIRST_ACTION, write); });
    setCachedRemoteStateOwner(ownerChange === "another-account" ? "meal-feedback-other" : null);
    if (ownerChange === "same-account-relogin") setCachedRemoteStateOwner("meal-feedback-owner");
    await act(async () => { expect(await api().retryMealAction()).toBe(false); });
    expect(write).toHaveBeenCalledOnce();
    expect(api().notice).toBeNull();
  });

  it.each(["success", "failure"])("does not show an old account's late %s or make it retryable", async (outcome) => {
    const pending = deferred();
    let result!: Promise<boolean>;
    await act(async () => { result = run(FIRST_ACTION, () => pending.promise); });
    setCachedRemoteStateOwner("meal-feedback-other");
    await act(async () => {
      if (outcome === "success") pending.resolve();
      else pending.reject(new Error("Old account request failed"));
    });
    expect(await result).toBe(false);
    expect(api().notice).toBeNull();
    expect(api().isSavingAction(FIRST_ACTION)).toBe(false);
    expect(await api().retryMealAction()).toBe(false);
  });

  it("starts only one write for two immediate calls of the same action", async () => {
    const pending = deferred(), write = vi.fn(() => pending.promise);
    let first!: Promise<boolean>, second!: Promise<boolean>;
    await act(async () => { first = run(FIRST_ACTION, write); second = run(FIRST_ACTION, write); });
    expect(write).toHaveBeenCalledOnce();
    expect(api().isSavingAction(FIRST_ACTION)).toBe(true);
    await act(async () => pending.resolve());
    expect(await first).toBe(true); expect(await second).toBe(false);
    expect(api().isSavingAction(FIRST_ACTION)).toBe(false);
  });
  it("tracks separate pending actions without replacing newer feedback with an older result", async () => {
    const first = deferred(), second = deferred();
    await act(async () => { void run(FIRST_ACTION, () => first.promise); void run(SECOND_ACTION, () => second.promise); });
    expect(api().isSavingAction(FIRST_ACTION)).toBe(true);
    expect(api().isSavingAction(SECOND_ACTION)).toBe(true);
    await act(async () => second.resolve());
    expect(api().feedback).toMatchObject({ status: "confirmed", actionId: SECOND_ACTION });
    expect(api().isSavingAction(FIRST_ACTION)).toBe(true);
    await act(async () => first.reject(new Error("Old request failed")));
    expect(api().feedback).toMatchObject({ status: "confirmed", actionId: SECOND_ACTION });
    expect(await api().retryMealAction()).toBe(false);
    expect(api().isSavingAction(FIRST_ACTION)).toBe(false);
  });
  it.each(["success", "failure"])("keeps a dismissed pending action locked and ignores its late %s notice", async (outcome) => {
    const pending = deferred(), write = vi.fn(() => pending.promise);
    await act(async () => { void run(FIRST_ACTION, write); });
    await act(async () => api().clearFeedback());
    expect(api().notice).toBeNull();
    expect(api().isSavingAction(FIRST_ACTION)).toBe(true);
    await act(async () => { void run(FIRST_ACTION, write); });
    expect(write).toHaveBeenCalledOnce();
    await act(async () => {
      if (outcome === "success") pending.resolve();
      else pending.reject(new Error("Dismissed request failed"));
    });
    expect(api().notice).toBeNull();
    expect(api().isSavingAction(FIRST_ACTION)).toBe(false);
    expect(await api().retryMealAction()).toBe(false);
  });
  it("retries the original operation once and never claims success before confirmation", async () => {
    const retry = deferred();
    const write = vi.fn().mockRejectedValueOnce(new Error("Initial outage")).mockReturnValueOnce(retry.promise);
    await act(async () => { expect(await run(FIRST_ACTION, write)).toBe(false); });
    expect(api().notice).toMatchObject({ severity: "warning", retryable: true });
    let attempt!: Promise<boolean>, duplicate!: Promise<boolean>;
    await act(async () => { attempt = api().retryMealAction(); duplicate = api().retryMealAction(); });
    expect(write).toHaveBeenCalledTimes(2);
    expect(container.textContent).not.toContain(SAVED);
    await act(async () => retry.resolve());
    expect(await attempt).toBe(true); expect(await duplicate).toBe(false);
    expect(api().notice).toMatchObject({ severity: "success", text: SAVED });
  });
  it("allows a new deliberate operation after a prior one has settled", async () => {
    const write = vi.fn(async () => undefined);
    await act(async () => { expect(await run(FIRST_ACTION, write)).toBe(true); });
    await act(async () => { expect(await run(FIRST_ACTION, write)).toBe(true); });
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("retains the newer retry when an older write succeeds afterward", async () => {
    const first = deferred();
    const newerWrite = vi.fn().mockRejectedValueOnce(new Error("New request failed")).mockResolvedValueOnce(undefined);
    await act(async () => { void run(FIRST_ACTION, () => first.promise); await run(SECOND_ACTION, newerWrite); });
    await act(async () => first.resolve());
    expect(api().feedback).toMatchObject({ status: "failed", actionId: SECOND_ACTION });
    await act(async () => { expect(await api().retryMealAction()).toBe(true); });
    expect(newerWrite).toHaveBeenCalledTimes(2);
    expect(api().feedback).toMatchObject({ status: "confirmed", actionId: SECOND_ACTION });
  });
  it("keeps retries removed after a failed notification is dismissed", async () => {
    const write = vi.fn(async () => { throw new Error("Synthetic outage"); });
    await act(async () => { await run(FIRST_ACTION, write); });
    await act(async () => api().clearFeedback());
    expect(await api().retryMealAction()).toBe(false);
    expect(write).toHaveBeenCalledOnce();
    expect(api().notice).toBeNull();
  });
});
