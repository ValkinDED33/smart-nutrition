// @vitest-environment jsdom
import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCurrentDate } from "./useCurrentDate";

const onDate = vi.fn();
const Harness = () => {
  const now = useCurrentDate();
  useEffect(() => { onDate(now); }, [now]);
  return <output>{now.toISOString()}</output>;
};
let root: Root, container: HTMLDivElement, mounted: boolean;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 11, 11, 17, 59, 30));
  container = document.createElement("div"); document.body.appendChild(container);
  root = createRoot(container); mounted = false; onDate.mockClear();
});
afterEach(async () => {
  if (mounted) await act(async () => root.unmount());
  container.remove(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals();
});
const render = async () => {
  await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
  mounted = true;
};

describe("visible local time for daily context", () => {
  it("keeps one interval under StrictMode and advances across a time boundary", async () => {
    await render(); expect(vi.getTimerCount()).toBe(1);
    await act(async () => vi.advanceTimersByTime(60_000));
    expect(container.textContent).toBe(new Date().toISOString());
    expect(new Date().getHours()).toBe(18);
  });

  it("does not refresh hidden UI and catches up immediately when visible again", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    await render(); const original = container.textContent;
    visibility.mockReturnValue("hidden");
    await act(async () => vi.advanceTimersByTime(60_000 * 90));
    expect(container.textContent).toBe(original);
    visibility.mockReturnValue("visible");
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(container.textContent).toBe(new Date().toISOString());
  });

  it("does not repeat updates for focus events in the same minute", async () => {
    await render(); onDate.mockClear();
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(onDate).not.toHaveBeenCalled();
    vi.setSystemTime(new Date(2026, 11, 12, 9));
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(onDate).toHaveBeenCalledOnce();
    expect(container.textContent).toBe(new Date().toISOString());
  });

  it("releases its interval and subscriptions after unmount", async () => {
    await render(); await act(async () => root.unmount()); mounted = false;
    onDate.mockClear(); expect(vi.getTimerCount()).toBe(0);
    vi.setSystemTime(new Date(2026, 11, 12, 9));
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      vi.advanceTimersByTime(60_000);
    });
    expect(onDate).not.toHaveBeenCalled();
  });
});
