// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import { normalizeProfileState } from "./model/store";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import AssistantCustomizationCard from "./AssistantCustomizationCard";
import { companionShopCatalog } from "../../companion";

const fixture = vi.hoisted(() => ({ language: "uk", profile: {} as RootState["profile"], save: vi.fn(), error: false }));
vi.mock("react-redux", () => ({ useSelector: (selector: (state: RootState) => unknown) => selector({ profile: fixture.profile } as RootState) }));
vi.mock("../../shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("./useProfileCloudAction", () => ({ useProfileCloudAction: () => ({ runProfileAction: fixture.save, saving: false, hasError: fixture.error, clearError: vi.fn() }) }));
vi.mock("./useCompanionRenderModePreference", () => ({ useCompanionRenderModePreference: () => ({ value: "2d", hasError: false, mark3dRuntimeError: vi.fn() }) }));
vi.mock("@features/assistant-3d", () => ({ CompanionAvatar: () => <div data-avatar />, Companion3DLoadingFallback: () => null }));
vi.mock("../companion/CompanionProgressCard", () => ({ default: () => <div data-progress /> }));

let root: Root, container: HTMLDivElement;
beforeEach(() => {
  fixture.profile = normalizeProfileState(undefined); fixture.language = "uk"; fixture.error = false;
  fixture.save.mockReset().mockResolvedValue(fixture.profile);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const render = async () => act(async () => root.render(<AppThemeProvider><MemoryRouter><AssistantCustomizationCard /></MemoryRouter></AppThemeProvider>));
const expand = async (label: string) => act(async () => {
  const summary = [...container.querySelectorAll("summary")].find((node) => node.textContent === label);
  if (!summary) throw new Error(`Missing disclosure: ${label}`);
  const details = summary.closest("details")!; details.open = true; details.dispatchEvent(new Event("toggle"));
});

describe("assistant settings presentation", () => {
  it.each([
    "robot_luna", "robot_orion", "robot_nova", "robot_iris", "robot_cosmos",
    "robot_crystal", "robot_cyber", "robot_flame", "robot_hologram", "shiba", "baby_dragon",
  ])("shows the catalog identity for %s instead of the cat fallback", async (kind) => {
    const item = companionShopCatalog.find((entry) => entry.companionKind === kind)!;
    for (const [language, appearance, title] of [
      ["uk", "Образ помічника", item.title.uk],
      ["pl", "Wygląd asystenta", item.title.pl],
      ["en", "Assistant appearance", item.title.en],
    ] as const) {
      fixture.language = language;
      fixture.profile = normalizeProfileState({ assistant: { companionKind: kind } });
      await render();
      await expand(appearance);
      expect(container.textContent).toContain(`${title} · `);
      expect(fixture.save).not.toHaveBeenCalled();
    }
  });

  it.each([
    ["uk", "Пам'ять і стиль підтримки", "Образ помічника", "Вибрати всі"],
    ["pl", "Pamięć i styl wsparcia", "Wygląd asystenta", "Wybierz wszystkie"],
    ["en", "Memory and support style", "Assistant appearance", "Select all"],
  ])("keeps primary fields visible and secondary settings reachable in %s", async (language, memory, appearance, selectAll) => {
    fixture.language = language; await render();
    expect(container.querySelectorAll("input:not([aria-hidden]):not([type=hidden]),textarea:not([aria-hidden])")).toHaveLength(3);
    expect(container.querySelectorAll('[role="combobox"]')).toHaveLength(2);
    expect(container.querySelectorAll("summary")).toHaveLength(3);
    expect(container.querySelector('[data-progress]')).toBeNull();
    expect(container.querySelector('[data-avatar]')).toBeNull();
    expect(container.querySelector('[data-assistant-customization-worker-toolbelt]')).toBeNull();
    expect(fixture.save).not.toHaveBeenCalled();
    await expand(appearance); expect(container.querySelector('[data-progress]')).not.toBeNull(); expect(container.querySelector('[data-avatar]')).not.toBeNull();
    await expand(memory);
    const select = [...container.querySelectorAll("button")].find((node) => node.textContent === selectAll)!;
    await act(async () => select.click());
    expect(fixture.save).toHaveBeenCalledTimes(1);
    const [action] = fixture.save.mock.calls[0]!;
    expect(action).toMatchObject({ type: "profile/setAssistantCustomization", payload: { onboarding: { mainFrictions: expect.any(Array) } } });
    expect(action.payload.onboarding.mainFrictions.length).toBeGreaterThan(0);
  });
  it("keeps save failures outside collapsed secondary controls", async () => {
    fixture.error = true; await render();
    const alert = container.querySelector('[role="alert"]'); expect(alert).not.toBeNull(); expect(alert?.closest("details")).toBeNull();
  });
});
