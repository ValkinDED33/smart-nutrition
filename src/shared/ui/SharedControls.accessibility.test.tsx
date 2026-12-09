// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Button, Chip, IconButton, ToggleButton, useTheme } from "@mui/material";
import { getContrastRatio } from "@mui/material/styles";
import { Utensils } from "lucide-react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { LanguageProvider } from "@shared/language";
import { removeClientStorageItem, setClientStorageItem } from "@shared/lib/clientPersistence";
import { LanguageMenuButton } from "@shared/components/LanguageMenuButton";
import { AIMasterBlueprintPanel } from "./AIMasterBlueprintPanel";
import { SectionTabs } from "./SectionTabs";

vi.mock("../components/AssistantAvatar", () => ({ AssistantAvatar: () => null }));
const MODE_KEY = "smart-nutrition.color-mode";
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove();
  removeClientStorageItem(MODE_KEY); removeClientStorageItem("smart-nutrition.language");
  delete document.body.dataset.snColorMode; vi.unstubAllGlobals();
});
const render = async (children: ReactNode, mode = "light") => {
  setClientStorageItem(MODE_KEY, mode);
  await act(async () => root.render(<AppThemeProvider><LanguageProvider>{children}</LanguageProvider></AppThemeProvider>));
};
const element = <T extends HTMLElement = HTMLElement>(selector: string, parent: ParentNode = document) => {
  const result = parent.querySelector<T>(selector);
  if (!result) throw new Error(`Missing control: ${selector}`);
  return result;
};
const key = async (target: HTMLElement, value: string) => act(async () => target.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true })));
const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const Palette = () => {
  const theme = useTheme();
  return <output data-palette data-primary={theme.palette.primary.main} data-on-primary={theme.palette.primary.contrastText} data-secondary={theme.palette.text.secondary} />;
};
const Tabs = () => {
  const [active, setActive] = useState("today");
  return <SectionTabs sections={[{ id: "today", label: "Today" }, { id: "food", label: "Food" }, { id: "chat", label: "Assistant" }]}
    activeSection={active} onChange={setActive} stickyOnMobile />;
};

describe("shared controls accessibility", () => {
  it.each(["light", "dark"])("keeps text and primary actions above AA on representative %s surfaces", async (mode) => {
    await render(<Palette />, mode);
    const palette = element("[data-palette]");
    const backgrounds = mode === "light" ? ["#ffffff", "#effdfa", "#e0f2fe", "#d0f3e6"] : ["#020617", "#0f172a", "#103028"];
    for (const background of backgrounds) {
      expect(getContrastRatio(palette.dataset.secondary!, background)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(token("--sn-text-secondary-strong"), background)).toBeGreaterThanOrEqual(4.5);
      expect(getContrastRatio(token("--sn-accent"), background)).toBeGreaterThanOrEqual(4.5);
    }
    const stops = token("--sn-action-gradient").match(/#[0-9a-f]{6}/gi)!;
    const rgb = (hex: string) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
    for (let index = 1; index < stops.length; index++) {
      const from = rgb(stops[index - 1]!), to = rgb(stops[index]!);
      for (let step = 0; step <= 32; step++) {
        const color = `rgb(${from.map((value, channel) => Math.round(value + (to[channel]! - value) * step / 32)).join(", ")})`;
        expect(getContrastRatio(palette.dataset.onPrimary!, color)).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(palette.dataset.primary).toBe(token("--sn-primary"));
  });
  it("gives shared buttons, icon tools, clickable chips and toggles at least 44px hit height", async () => {
    await render(<><Button data-control="button">Save</Button><IconButton aria-label="Tool" data-control="icon"><Utensils size={16} /></IconButton>
      <Chip data-control="chip" clickable label="Follow up" /><ToggleButton value="one" data-control="toggle">One</ToggleButton><Tabs /></>);
    for (const control of document.querySelectorAll<HTMLElement>("[data-control], [role=tab]")) {
      expect(parseFloat(getComputedStyle(control).minHeight)).toBeGreaterThanOrEqual(44);
    }
    expect(getComputedStyle(element('[data-control="icon"]')).minWidth).toBe("44px");
  });
  it("keeps roving focus, arrow wrapping and Home/End navigation on tabs", async () => {
    await render(<Tabs />);
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    tabs[0]!.focus(); await key(tabs[0]!, "ArrowRight");
    expect(document.activeElement).toBe(tabs[1]); expect(tabs[1]!.getAttribute("aria-selected")).toBe("true");
    await key(tabs[1]!, "End"); expect(document.activeElement).toBe(tabs[2]);
    await key(tabs[2]!, "ArrowRight"); expect(document.activeElement).toBe(tabs[0]);
    await key(tabs[0]!, "ArrowLeft"); expect(document.activeElement).toBe(tabs[2]);
    await key(tabs[2]!, "Home"); expect(document.activeElement).toBe(tabs[0]);
    expect(tabs.filter((tab) => tab.tabIndex === 0)).toHaveLength(1);
    expect(tabs[0]!.getAttribute("aria-current")).toBe("page");
  });
  it("focuses the selected language, supports arrows and restores the trigger after Escape", async () => {
    const onChange = vi.fn();
    await render(<LanguageMenuButton value="uk" ariaLabel="Language" onChange={onChange} />);
    const trigger = element<HTMLButtonElement>('button[aria-haspopup="menu"]'); trigger.focus();
    await act(async () => trigger.click());
    const menu = element('[role="menu"]');
    expect(menu.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.textContent).toContain("Українська");
    await key(document.activeElement as HTMLElement, "ArrowUp");
    expect(document.activeElement?.textContent).toContain("Polski");
    await key(document.activeElement as HTMLElement, "Escape");
    await vi.waitFor(() => expect(document.querySelector('[role="menu"]')).toBeNull());
    expect(document.activeElement).toBe(trigger); expect(onChange).not.toHaveBeenCalled();
  });
  it("keeps the language tooltip available while a profile save disables its button", async () => {
    const warning = vi.spyOn(console, "warn");
    try {
      await render(<LanguageMenuButton value="uk" ariaLabel="Language" onChange={vi.fn()} disabled />);
      const trigger = element<HTMLButtonElement>('button[aria-haspopup="menu"]');
      expect(trigger.disabled).toBe(true);
      expect(trigger.parentElement?.tagName).toBe("SPAN");
      expect(warning).not.toHaveBeenCalled();
    } finally { warning.mockRestore(); }
  });
  it("names both action-hub toggles and preserves expansion and action handlers", async () => {
    const action = vi.fn();
    await render(<AIMasterBlueprintPanel eyebrow="AI Timeline" title="Today" description="Current activity"
      patterns={Array.from({ length: 5 }, (_, index) => ({ key: `action-${index}`, label: `Action ${index}`, description: "Details", icon: Utensils, accent: "#22d3ee", onClick: action }))} />);
    const desktop = element<HTMLButtonElement>("[data-ai-action-hub-toggle]");
    expect(getComputedStyle(element("[data-ai-action-hub-panel]")).position).toBe("relative");
    expect(getComputedStyle(element("[data-ai-action-hub-panel]")).isolation).toBe("isolate");
    expect(getComputedStyle(element("[data-ai-action-hub-content]")).zIndex).toBe("1");
    expect(desktop.getAttribute("aria-label")).toBe("Показати більше дій");
    expect(desktop.getAttribute("aria-controls")).toBeTruthy();
    expect(getComputedStyle(desktop).width).toBe("44px"); expect(getComputedStyle(desktop).height).toBe("44px");
    expect(getComputedStyle(element("[data-ai-action-hub-mobile-toggle]")).minHeight).toBe("44px");
    await act(async () => desktop.click());
    expect(desktop.getAttribute("aria-expanded")).toBe("true");
    expect(desktop.getAttribute("aria-label")).toBe("Згорнути дії");
    await act(async () => element('[data-ai-action-hub-action="action-4"]').click());
    expect(action).toHaveBeenCalledOnce();
  });
});
