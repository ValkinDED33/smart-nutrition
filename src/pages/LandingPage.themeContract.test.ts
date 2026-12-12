import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readLandingPageSource = async () => {
  const sources = await Promise.all([
    "./LandingPage.tsx",
    "./landing/landingCopy.ts",
    "./landing/landingScene.ts",
    "./landing/landingRotation.ts",
    "./landing/LandingAssistantWorkerAvatar.tsx",
    "./landing/LandingHero.tsx",
    "./landing/CompanionExperienceScene.tsx",
    "./landing/CompanionCapabilitySlider.tsx",
    "./landing/AIDiscoveryAccordion.tsx",
    "./landing/LandingExtendedSections.tsx",
    "./landing/FinalCta.tsx",
  ].map((path) => readFile(new URL(path, import.meta.url), "utf8")));

  return sources.join("\n");
};

const readAppLayoutSource = () =>
  readFile(new URL("../app/layouts/AppLayout.tsx", import.meta.url), "utf8");

describe("LandingPage theme contract", () => {
  it("keeps landing visuals driven by the active color mode", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("const scene = getLandingScene(isDarkMode);");
    expect(source).toContain("background: scene.pageBackground");
    expect(source).toContain("<AnalyticsPanel copy={copy} isDarkMode={isDarkMode} />");
    expect(source).toContain("<MobileCommunityPanel copy={copy} isDarkMode={isDarkMode} />");
  });

  it("keeps example surfaces driven by the active theme", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("phoneCardBg: isDarkMode");
    expect(source).toContain("bgcolor: scene.phoneCardBg");
    expect(source).toContain("color: scene.heroText");
    expect(source).toContain("copy.journey.exampleLabel");
    expect(source).not.toContain("analyticsAdviceBg");
    expect(source).not.toContain('bgcolor: "#f8fafc"');
    expect(source).not.toContain('bgcolor: "white"');
  });

  it("keeps guest landing navigation over the hero artwork", async () => {
    const source = await readAppLayoutSource();

    expect(source).toContain(
      'position={isLandingRoute && !user ? "absolute" : "sticky"}',
    );
    expect(source).toContain(
      'isLandingRoute && !user ? "transparent" : NAV_SURFACE_BACKGROUND',
    );
    expect(source).toContain(
      'boxShadow: isLandingRoute && !user ? "none" : "var(--sn-shadow-soft)"',
    );
  });

  it("keeps guest navigation localized instead of mixing product languages", async () => {
    const source = await readAppLayoutSource();

    expect(source).toContain('{ label: "AI-помічник", href: LANDING_AI_HREF }');
    expect(source).toContain('{ label: "Спільнота", href: LANDING_COMMUNITY_HREF }');
    expect(source).toContain('{ label: "AI asystent", href: LANDING_AI_HREF }');
    expect(source).toContain('{ label: "Społeczność", href: LANDING_COMMUNITY_HREF }');
    expect(source).not.toContain('{ label: "AI assistant", href: LANDING_AI_HREF }');
  });

  it("keeps guest landing nav labels on one line", async () => {
    const source = await readAppLayoutSource();

    expect(source).toContain("GUEST_LANDING_NAV_ITEM_SX");
    expect(source).toContain('minWidth: "max-content"');
    expect(source).toContain('whiteSpace: "nowrap"');
    expect(source).toContain('lineHeight: 1');
    expect(source).toContain('fontSize: { lg: 13, xl: 14 }');
    expect(source).toContain('maxWidth: "calc(100vw - 520px)"');
  });

  it("keeps Ukrainian and Polish landing copy in native product language", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("Побачити помічника");
    expect(source).toContain("простір з помічником");
    expect(source).toContain("Поставте запитання, розберіть день");
    expect(source).toContain("Сканер їжі без загадок");
    expect(source).toContain("Живий помічник");
    expect(source).toContain("Один AI-працівник, багато реальних інструментів");
    expect(source).toContain("Попередня можливість помічника");
    expect(source).toContain("Нагадування у вашому ритмі");
    expect(source).toContain("Zobacz asystenta");
    expect(source).toContain("przestrzeń z asystentem");
    expect(source).toContain("Zadaj pytanie, omów dzień");
    expect(source).toContain("Skaner jedzenia bez zgadywania");
    expect(source).toContain("Żywy asystent");
    expect(source).toContain("Jeden pracownik AI, wiele prawdziwych narzędzi");
    expect(source).toContain("Poprzednia możliwość asystenta");
    expect(source).toContain("Przypomnienia w Twoim rytmie");
    expect(source).not.toContain("Побачити companion");
    expect(source).not.toContain("companion-платформа");
    expect(source).not.toContain("запитати companion");
    expect(source).not.toContain("Zobacz companion");
    expect(source).not.toContain("companion-platforma");
    expect(source).not.toContain("zapytaj companion");
    expect(source).not.toContain("AI companion");
    expect(source).not.toContain("with their companion");
    expect(source).not.toContain("companion platform");
    expect(source).not.toContain("ask companion");
    expect(source).toContain("AI assistant");
    expect(source).not.toMatch(/socialProof|10[ ,]000\+/);
    expect(source).toContain("assistant platform");
    expect(source).toContain("Ask a question, reflect on your day");
  });

  it("keeps the first-viewport companion as a living branded scene", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("AIDiscoveryAccordion");
    expect(source).toContain("CompanionCapabilitySlider");
    expect(source).toContain('data-landing-hero-blueprint="true"');
    expect(source).toContain('data-landing-capability-slider="true"');
    expect(source).toContain('data-landing-slider-function-preview="true"');
    expect(source).toContain('data-landing-ai-accordion="true"');
    expect(source).toContain("landingCompanionOrbitRings");
    expect(source).toContain("landingCompanionSignalNodes");
    expect(source).toContain('data-landing-living-companion-field="true"');
    expect(source).toContain('data-landing-living-companion-stage="true"');
    expect(source).toContain('data-landing-companion-toolbelt="true"');
    expect(source).toContain('data-landing-ai-worker-signal="true"');
    expect(source).toContain("const companionToolBadges = LANDING_WORKER_TOOL_IDS.map");
    expect(source).toContain("const workerSignals = copy.sceneCards.map");
    expect(source).toContain("landingCompanionOrbit");
    expect(source).toContain("landingCompanionSignal");
    expect(source).toContain("prefers-reduced-motion: reduce");
    expect(source).toContain("playAIDiscoverySound");
    expect(source).toContain("playGentleClickSound");
  });

  it("makes the guest landing feel like an AI worker is already on duty", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("LandingAssistantWorkerAvatar");
    expect(source).toContain("LANDING_DEFAULT_COMPANION_KIND");
    expect(source).toContain('data-landing-assistant-worker-avatar');
    expect(source).not.toContain('variant="robot"');
    expect(source).toContain("Тут працює твій");
    expect(source).toContain("AI-працівник уже поруч");
    expect(source).toContain("Ваш AI-помічник допомагає з їжею, водою, нагадуваннями й прогресом.");
    expect(source).toContain("Помічник на зміні");
    expect(source).toContain("Той самий працівник приймає фото, задачі, воду, ліки і тиск.");
    expect(source).toContain("Tu pracuje Twój");
    expect(source).toContain("AI pracownik jest już obok");
    expect(source).toContain("Twój asystent AI pomaga z jedzeniem, wodą, przypomnieniami i postępami.");
    expect(source).toContain("Asystent na zmianie");
    expect(source).toContain("Your");
    expect(source).toContain("AI worker");
    expect(source).toContain("is already on duty");
    expect(source).toContain("Your AI assistant helps with food, water, reminders, and progress.");
    expect(source).toContain("Assistant on duty");
  });

  it("places the capability slider as the first detailed section after the calm hero", async () => {
    const source = await readLandingPageSource();

    expect(source.indexOf("<Hero copy={copy} isDarkMode={isDarkMode} />")).toBeLessThan(
      source.indexOf("<CompanionCapabilitySlider copy={copy} isDarkMode={isDarkMode} />"),
    );
    expect(
      source.indexOf("<CompanionCapabilitySlider copy={copy} isDarkMode={isDarkMode} />"),
    ).toBeLessThan(
      source.indexOf("<AIDiscoveryAccordion copy={copy} isDarkMode={isDarkMode} />"),
    );
  });

  it("keeps landing product rotation stable during a render while changing on page load", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("createLandingRotationStart");
    expect(source).toContain("globalThis.crypto.getRandomValues");
    expect(source).not.toContain("Math.random");
    expect(source).toContain("const [heroInsightStart] = useState(() =>");
    expect(source).toContain("const [heroLineIndex] = useState(() =>");
    expect(source).toContain("const [insightStart] = useState(() =>");
    expect(source).toContain("getRotatedItems(");
  });

  it("keeps the landing hero from overlapping on medium desktop widths", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain('display: { xs: "flex", md: "grid", lg: "grid" }');
    expect(source).toContain('position: "relative"');
    expect(source).toContain('gridColumn: { md: "2", lg: "2" }');
    expect(source).not.toContain("SHOW_EXTENDED_LANDING_SECTIONS");
    expect(source).toContain('data-landing-section-navigation="true"');
    expect(source).toContain('minHeight: 44');
    expect(source).toContain('gridRow: { md: 2 }');
    expect(source).toContain('md: "minmax(0, 0.86fr) minmax(340px, 0.74fr)"');
    expect(source).toContain('lg: "minmax(0, 0.78fr) minmax(520px, 1fr)"');
    expect(source).toContain("fontSize: { xs: 28, sm: 48, md: 44, lg: 56, xl: 64 }");
    expect(source).toContain('textWrap: "balance"');
    expect(source).toContain('width: "100%"');
  });

  it("keeps landing magic interactions accessible instead of hover-only", async () => {
    const source = await readLandingPageSource();

    expect(source).toContain("aria-expanded={isOpen}");
    expect(source).toContain("aria-controls={panelId}");
    expect(source).toContain("role=\"region\"");
    expect(source).toContain("transform: isOpen ? \"rotate(180deg)\" : \"rotate(0deg)\"");
    expect(source).toContain("aria-label={copy.sliderPreviousLabel}");
    expect(source).toContain("aria-label={copy.sliderNextLabel}");
    expect(source).toContain("aria-label={copy.sliderAriaLabel}");
    expect(source).toContain("assistantTools");
    expect(source).toContain("getAssistantToolIcon(index)");
    expect(source).toContain('data-landing-discovery-window="true"');
    expect(source).toContain("getNutritionInsightIcon(item, index)");
    expect(source).toContain('data-landing-nutrition-ingredient-window="true"');
    expect(source).toContain('data-landing-nutrition-mini-table="true"');
    expect(source).toContain("copy.nutritionContainsLabel");
    expect(source).toContain("copy.nutritionBenefitLabel");
    expect(source).toContain("copy.nutritionNoteLabel");
    expect(source).toContain("Морська капуста");
    expect(source).toContain("йод, магній, клітковина");
    expect(source).toContain("Устриці і морепродукти");
    expect(source).toContain("аргінін, магній, цинк");
    expect(source).toContain("Wodorosty morskie");
    expect(source).toContain("Seaweed");
    expect(source).toContain("Oysters and seafood");
    expect(source).toContain("const slides: CompanionCapabilitySlide[] = assistantTools.map");
    expect(source).toContain("{copy.sliderTitle}");
    expect(source).toContain("{copy.sliderBody}");
    expect(source).toContain('"&:focus-visible"');
    expect(source).toContain('"&:hover"');
    expect(source).toContain('gridTemplateColumns: { xs: "1fr", lg: "0.48fr 0.52fr" }');
    expect(source).toContain("transform: LANDING_HOVER_LIFT");
  });
});
