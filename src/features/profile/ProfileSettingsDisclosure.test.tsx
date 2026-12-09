// @vitest-environment jsdom
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileSettingsDisclosure } from "./ProfileSettingsDisclosure";

let root: Root, container: HTMLDivElement;
const mounted = vi.fn();
const Content = () => { useEffect(() => { mounted(); }, []); return <input aria-label="Draft" defaultValue="Original" />; };
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); mounted.mockClear();
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const render = async (initiallyOpen = false, owner = "a") => act(async () => root.render(
  <ProfileSettingsDisclosure key={owner} label="Account data" initiallyOpen={initiallyOpen}><Content /></ProfileSettingsDisclosure>
));
const toggle = async (open: boolean) => act(async () => {
  const details = container.querySelector("details")!;
  details.open = open; details.dispatchEvent(new Event("toggle"));
});

describe("profile settings disclosure", () => {
  it("names the native keyboard control and defers private content until opening", async () => {
    await render();
    const summary = container.querySelector("summary")!;
    expect(summary.textContent).toBe("Account data");
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById(summary.getAttribute("aria-controls")!)).not.toBeNull();
    expect(getComputedStyle(summary).minHeight).toBe("44px");
    expect(mounted).not.toHaveBeenCalled();
    await toggle(true); expect(summary.getAttribute("aria-expanded")).toBe("true"); expect(mounted).toHaveBeenCalledTimes(1);
  });
  it("retains the same input and unsaved value when collapsed and reopened", async () => {
    await render(); await toggle(true);
    const input = container.querySelector("input")!; input.value = "Unsubmitted value";
    await toggle(false); await toggle(true);
    expect(container.querySelector("input")).toBe(input); expect(input.value).toBe("Unsubmitted value"); expect(mounted).toHaveBeenCalledTimes(1);
  });
  it("supports an initially open section and resets visited content for another owner", async () => {
    await render(true); expect(mounted).toHaveBeenCalledTimes(1);
    await render(false, "b"); expect(container.querySelector("details")?.open).toBe(false); expect(container.querySelector("input")).toBeNull();
  });
});
