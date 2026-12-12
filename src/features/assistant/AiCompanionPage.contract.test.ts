import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSource = (path: string) => readFile(path, "utf8");
const AI_COMPANION_PAGE_SOURCE = "src/pages/AiCompanionPage.tsx";
const HOME_PAGE_SOURCE = "src/pages/HomePage.tsx";
const LANDING_PAGE_SOURCES = [
  "src/pages/LandingPage.tsx",
  "src/pages/landing/landingCopy.ts",
  "src/pages/landing/landingScene.ts",
  "src/pages/landing/landingRotation.ts",
  "src/pages/landing/LandingAssistantWorkerAvatar.tsx",
  "src/pages/landing/LandingHero.tsx",
  "src/pages/landing/CompanionExperienceScene.tsx",
  "src/pages/landing/CompanionCapabilitySlider.tsx",
  "src/pages/landing/AIDiscoveryAccordion.tsx",
  "src/pages/landing/LandingExtendedSections.tsx",
  "src/pages/landing/FinalCta.tsx",
];
const ECOSYSTEM_PULSE_SOURCE = "src/features/assistant/EcosystemPulse.tsx";
const COMPANION_SHOP_SOURCE = "src/features/profile/CompanionShopCard.tsx";
const ASSISTANT_CUSTOMIZATION_SOURCE =
  "src/features/profile/AssistantCustomizationCard.tsx";

describe("AiCompanionPage contract", () => {
  it("exposes one canonical chat outside settings with a deep link", async () => {
    const source = await readSource(AI_COMPANION_PAGE_SOURCE);

    expect(source).toContain('requestedSection === "chat"');
    expect(source).toContain('id: "chat", label: getSectionLabel(copy, "chat")');
    expect(source).toContain('data-ai-assistant-chat="true"');
    expect(source.match(/<AssistantRuntimeCard\s*\/>/g)).toHaveLength(1);
    expect(source).not.toContain('resetKey="ai-companion:settings-runtime"');
  });

  it("keeps assistant sections accessibility copy localized", async () => {
    const source = await readSource(AI_COMPANION_PAGE_SOURCE);

    expect(source).toContain("sectionsAriaLabel");
    expect(source).toContain("Розділи помічника");
    expect(source).toContain("Sekcje asystenta");
    expect(source).toContain("Assistant sections");
    expect(source).toContain("ariaLabel={copy.sectionsAriaLabel}");
    expect(source).not.toContain('ariaLabel="Assistant companion sections"');
  });

  it("keeps the coach page assistant copy product-grade instead of old placeholder wording", async () => {
    const source = await readSource(AI_COMPANION_PAGE_SOURCE);

    expect(source).toContain("Помічник Smart Nutrition");
    expect(source).toContain("Перший день разом");
    expect(source).toContain("Перевіримо прогрес");
    expect(source).toContain("Підтримка без тиску");
    expect(source).toContain("Як помічник з'являється");
    expect(source).toContain("Ефектно");
    expect(source).not.toMatch(
      /Стиль присутності|Легкий образ|Живий образ|Новий помічник|Час перевірити прогрес|М'який контроль|ваш помічник|Styl obecności|Lekki wygląd|Żywy wygląd|Nowy asystent|Czas sprawdzić progres|Presence style|Light look|Living look|New assistant|Check-in due|Gentle control/
    );
  });

  it("keeps the coach page as a real AI worker command center", async () => {
    const source = await readSource(AI_COMPANION_PAGE_SOURCE);

    expect(source).toContain("assistantWorkerTools");
    expect(source).toContain("getAssistantWorkerToolText");
    expect(source).toContain("AssistantWorkerToolId");
    expect(source).toContain("getAssistantToolIcon");
    expect(source).toContain('data-ai-worker-command-center="true"');
    expect(source).toContain('data-ai-worker-metric="true"');
    expect(source).toContain('data-ai-worker-route-item="true"');
    expect(source).toContain('data-ai-worker-tool-grid="true"');
    expect(source).toContain('data-ai-worker-tool="true"');
    expect(source).toContain('data-ai-worker-live-shift="true"');
    expect(source).toContain('data-ai-worker-live-sync="true"');
    expect(source).toContain('data-ai-worker-live-steps="true"');
    expect(source).toContain('data-ai-worker-live-toolbelt="true"');
    expect(source).toContain('data-ai-worker-command-orbit="true"');
    expect(source).toContain('data-ai-worker-focus-rail="true"');
    expect(source).toContain('display: { xs: "flex", md: "grid" }');
    expect(source).toContain('flex: { xs: "0 0 236px", md: "initial" }');
    expect(source).toContain('data-ai-worker-hologram-panel="today"');
    expect(source).toContain('data-ai-worker-hologram-panel="analysis"');
    expect(source).toContain('data-ai-worker-orbit-actions="true"');
    expect(source).toContain("data-ai-worker-orbit-action={id}");
    expect(source).toContain("Жива зміна помічника");
    expect(source).toContain("Робочий пояс");
    expect(source).toContain("Żywa zmiana asystenta");
    expect(source).toContain("Live assistant shift");
    expect(source).toContain("Я працюю з твоїм днем");
    expect(source).toContain("Їжа, вода, ліки, тиск, сім'я, Telegram і прогрес");
    expect(source).toContain("Інструменти помічника");
    expect(source).toContain("Pracuję z Twoim dniem");
    expect(source).toContain("I am working with your day");
    expect(source).toContain("This is one worker acting through real Smart Nutrition surfaces");
    expect(source).not.toContain("id: \"plan\"");
    expect(source).not.toContain("...copy.toolLabels");
    expect(source).not.toContain("ВАШ ПОМІЧНИК");
  });

  it("spreads the fixed assistant worker standard beyond the coach page", async () => {
    const homeSource = await readSource(HOME_PAGE_SOURCE);
    const pulseSource = await readSource(ECOSYSTEM_PULSE_SOURCE);

    expect(homeSource).toContain('data-ai-worker-command-center="true"');
    expect(homeSource).toContain('data-ai-worker-home-center="true"');
    expect(homeSource).toContain('data-ai-worker-metric="true"');
    expect(homeSource).toContain('data-ai-worker-route-item="true"');
    expect(homeSource).toContain('data-ai-worker-tool-grid="true"');
    expect(homeSource).toContain('data-ai-worker-tool="true"');
    expect(homeSource).toContain("assistantWorkerTools.map");
    expect(homeSource).toContain("getAssistantWorkerToolText");
    expect(homeSource).toContain("AssistantWorkerToolId");
    expect(homeSource).toContain("getHomeWorkerToolIcon");
    expect(homeSource).toContain("variant={assistant.companionKind}");
    expect(homeSource).not.toContain('variant="robot"');
    expect(homeSource).not.toContain("const quickDockActions = [");
    expect(pulseSource).toContain('data-ai-worker-pulse="true"');
    expect(pulseSource).toContain('data-ai-worker-pulse-tools="true"');
    expect(pulseSource).toContain('data-ai-worker-pulse-drawer="true"');
    expect(pulseSource).toContain('data-ai-worker-pulse-chevron="true"');
    expect(pulseSource).toMatch(/component="summary"\s+sx=\{\{\s+minHeight: 44,/);
    expect(pulseSource).toContain("assistantWorkerTools");
    expect(pulseSource).toContain("getAssistantWorkerToolText");
    expect(pulseSource).toContain("AI-працівник поруч");
    expect(pulseSource).toContain("AI-працівник");
    expect(pulseSource).not.toContain('label: "Жива екосистема"');
  });

  it("keeps assistant shop capabilities on the same canonical worker toolbelt", async () => {
    const shopSource = await readSource(COMPANION_SHOP_SOURCE);
    const customizationSource = await readSource(ASSISTANT_CUSTOMIZATION_SOURCE);

    expect(shopSource).toContain('data-companion-shop-capabilities="true"');
    expect(shopSource).toContain("assistantWorkerTools");
    expect(shopSource).toContain("getAssistantWorkerToolText");
    expect(shopSource).toContain("AssistantWorkerToolId");
    expect(shopSource).toContain('key: "photo"');
    expect(shopSource).toContain('key: "telegram"');
    expect(shopSource).not.toContain("tools: {");
    expect(shopSource).not.toContain("copy.tools.map");
    expect(customizationSource).toContain(
      'data-assistant-customization-worker-toolbelt="true"'
    );
    expect(customizationSource).toContain("assistantWorkerTools.map");
    expect(customizationSource).toContain("getAssistantWorkerToolText");
    expect(customizationSource).toContain("AssistantWorkerToolId");
    expect(customizationSource).not.toContain("copy.workerTools.map");
  });

  it("keeps the public landing assistant toolbelt on the canonical worker manifest", async () => {
    const landingSource = (await Promise.all(LANDING_PAGE_SOURCES.map(readSource))).join("\n");

    expect(landingSource).toContain('data-landing-companion-toolbelt="true"');
    expect(landingSource).toContain("LANDING_WORKER_TOOL_IDS");
    expect(landingSource).toContain("assistantWorkerTools");
    expect(landingSource).toContain("getAssistantWorkerToolText");
    expect(landingSource).toContain("AssistantWorkerToolId");
    expect(landingSource).toContain("getLandingWorkerToolIcon");
    expect(landingSource).not.toContain(
      "const companionToolBadges = copy.featureRail.map"
    );
  });
});
