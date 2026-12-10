// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProfileSectionTabs } from "./ProfileSectionTabs";

const ASSISTANT_HASH = "#assistant";

vi.mock("@shared/ui", () => ({ SectionTabs: ({ sections, activeSection, onChange }: { sections: { id: string; label: string }[]; activeSection: string; onChange: (id: string) => void }) => <nav data-nano-section-tabs>{sections.map((section) => <button role="tab" key={section.id} aria-selected={section.id === activeSection} aria-current={section.id === activeSection ? "page" : undefined} onClick={() => onChange(section.id)}>{section.label}</button>)}</nav> }));
let root: Root, container: HTMLDivElement;
const scrolled: Element[] = [];
const originalScroll = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  scrolled.length = 0;
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: function (this: Element) { scrolled.push(this); } });
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); if (originalScroll) Object.defineProperty(Element.prototype, "scrollIntoView", originalScroll); else Reflect.deleteProperty(Element.prototype, "scrollIntoView"); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const render = async (hash: string, assistantLabel = "Assistant") => act(async () => root.render(<MemoryRouter initialEntries={[`/profile${hash}`]}><ProfileSectionTabs ariaLabel="Settings" sections={[
  { id: "data", label: "Data", content: <input aria-label="Profile data" /> },
  { id: "assistant", label: assistantLabel, content: <input aria-label="Assistant name" /> },
  { id: "telegram", label: "Telegram", aliases: ["telegram-connect"], content: <div id="telegram-connect">Telegram connection</div> },
]} /></MemoryRouter>));

describe("profile settings deep links", () => {
  const narrowRail = () => vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    if (this.hasAttribute("data-nano-section-tabs")) return new DOMRect(0, 0, 100, 44);
    if (this.getAttribute("aria-selected") === "true") return new DOMRect(150, 0, 70, 44);
    return new DOMRect();
  });
  it("reveals the selected tab after a resize without scrolling the page vertically again", async () => {
    narrowRail(); await render(ASSISTANT_HASH);
    const rail = container.querySelector<HTMLElement>("[data-nano-section-tabs]")!;
    expect(rail.scrollLeft).toBe(120); rail.scrollLeft = 0;
    await act(async () => window.dispatchEvent(new Event("resize")));
    expect(rail.scrollLeft).toBe(120); expect(scrolled).toHaveLength(1);
  });
  it("reveals translated labels without resetting the selected section", async () => {
    narrowRail(); await render(ASSISTANT_HASH);
    const rail = container.querySelector<HTMLElement>("[data-nano-section-tabs]")!; rail.scrollLeft = 0;
    await render(ASSISTANT_HASH, "Asystent");
    expect(rail.scrollLeft).toBe(120);
    expect(container.querySelector('[aria-selected="true"]')?.textContent).toBe("Asystent");
    expect(scrolled).toHaveLength(1);
  });
  it.each(["#telegram", "#telegram-connect", "#%74elegram-connect"])("restores the canonical Telegram section from %s", async (hash) => {
    await render(hash);
    expect(container.querySelector('#telegram #telegram-connect')).not.toBeNull();
    expect(container.querySelector('#data')).toBeNull();
    expect(scrolled).toEqual([container.querySelector('#telegram')]);
    expect([...container.querySelectorAll('button[aria-current="page"]')].map((button) => button.textContent)).toEqual(["Telegram"]);
  });
  it("scrolls a valid selected section after its lazy parent has mounted", async () => {
    await render(ASSISTANT_HASH);
    expect(container.querySelector('#assistant input[aria-label="Assistant name"]')).not.toBeNull();
    expect(scrolled).toEqual([container.querySelector(ASSISTANT_HASH)]);
  });
  it("does not jump to the default section for missing or invalid hashes", async () => {
    await render("#missing");
    expect(container.querySelector("#data")).not.toBeNull();
    expect(scrolled).toHaveLength(0);
  });
  it("updates the selected destination and scrolls when a settings tab changes", async () => {
    await render("");
    const button = [...container.querySelectorAll("button")].find((node) => node.textContent === "Assistant")!;
    await act(async () => button.click());
    expect(button.getAttribute("aria-current")).toBe("page");
    expect(scrolled).toEqual([container.querySelector(ASSISTANT_HASH)]);
  });
});
