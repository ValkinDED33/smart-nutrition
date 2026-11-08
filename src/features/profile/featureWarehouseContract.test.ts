import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (path: string) =>
  readFileSync(resolve(process.cwd(), path), "utf8");
const PREMIUM_ACCESS_CARD_SOURCE_PATH = "src/features/profile/PremiumAccessCard.tsx";
const COMPANION_SHOP_CARD_SOURCE_PATH = "src/features/profile/CompanionShopCard.tsx";
const APP_SOURCE_PATH = "src/App.tsx";
const AI_COMPANION_PAGE_SOURCE_PATH = "src/pages/AiCompanionPage.tsx";
const COMPANION_SHOP_ROUTE = "/assistant/shop";
const LEGACY_COMPANION_SHOP_ROUTE = "/companion-shop";

const collectSourceFiles = (roots: string[]) => {
  const pending = roots.map((root) => resolve(process.cwd(), root));
  const sourceFiles: string[] = [];

  while (pending.length > 0) {
    const currentPath = pending.pop();

    if (!currentPath) {
      continue;
    }

    const currentStats = statSync(currentPath);

    if (currentStats.isDirectory()) {
      for (const entry of readdirSync(currentPath)) {
        pending.push(resolve(currentPath, entry));
      }
      continue;
    }

    if (/\.(mjs|ts|tsx)$/.test(currentPath) && !/\.test\.(mjs|ts|tsx)$/.test(currentPath)) {
      sourceFiles.push(currentPath);
    }
  }

  return sourceFiles;
};

describe("profile feature warehouse contract", () => {
  it("does not expose disconnected premium purchase buttons", () => {
    const source = readSource(PREMIUM_ACCESS_CARD_SOURCE_PATH);

    expect(source).not.toContain("comingSoon");
    expect(source).not.toContain("Start 7-day trial");
    expect(source).not.toContain("Activate Pro");
    expect(source).not.toContain("disabled\n");
  });

  it("keeps premium plan labels and subscription statuses localized", () => {
    const source = readSource(PREMIUM_ACCESS_CARD_SOURCE_PATH);

    expect(source).toContain("Поточний");
    expect(source).toContain("Aktualny");
    expect(source).toContain("AI-супровід");
    expect(source).toContain("Opieka AI");
    expect(source).toContain("AI Guidance");
    expect(source).toContain("Підсумок помічника");
    expect(source).toContain("Podsumowanie asystenta");
    expect(source).toContain("Assistant summary");
    expect(source).toContain("Їжа і вода");
    expect(source).toContain("Jedzenie i woda");
    expect(source).toContain("Без активної підписки");
    expect(source).toContain("Brak aktywnej subskrypcji");
    expect(source).toContain("getPremiumStatusLabel(copy, premium.status)");
    expect(source).not.toContain("coach-режим");
    expect(source).not.toContain("tryb coach");
    expect(source).not.toContain("coach mode");
    expect(source).not.toContain("Підсумок coach");
    expect(source).not.toContain("Podsumowanie coach");
    expect(source).not.toContain("Coach summary");
    expect(source).not.toContain("FOOD_WATER_TRACKING_FEATURE");
    expect(source).not.toContain("label={`${copy.status}: ${premium.status}`");
  });

  it("keeps personalization surfaces free from onboarding/fokus planning labels", () => {
    const source = [
      readSource("src/features/community/CommunityHubCard.tsx"),
      readSource("src/features/profile/BehaviorPersonalizationCard.tsx"),
      readSource("src/features/meal/SmartRecommendations.tsx"),
    ].join("\n");

    expect(source).toContain("communityApi.requestFriend");
    expect(source).not.toContain("applyCommunityActionInCloud");
    expect(source).toContain("головний напрям звичок");
    expect(source).toContain("główny kierunek nawyków");
    expect(source).toContain("Особистий напрям");
    expect(source).toContain("Osobisty kierunek");
    expect(source).toContain("Personal direction");
    expect(source).not.toMatch(
      /Ваш фокус із онбордингу|Twój fokus z onboardingu|Your onboarding focus|фокус на звички|fokus na nawyki|Особистий фокус|Osobisty fokus|Personal focus/
    );
  });

  it("does not show unavailable companion shop items as coming soon inventory", () => {
    const source = readSource(COMPANION_SHOP_CARD_SOURCE_PATH);

    expect(source).toContain("companionShopCatalog.filter((item) => item.available)");
    expect(source).toContain('data-companion-shop-studio="true"');
    expect(source).toContain('data-companion-live-preview="true"');
    expect(source).toContain('data-companion-shop-capabilities="true"');
    expect(source).toContain('data-companion-live-preview-orbit="true"');
    expect(source).toContain('data-companion-shop-collection-summary="true"');
    expect(source).toContain("freeBaseCount");
    expect(source).toContain("collectibleCount");
    expect(source).toContain("Безкоштовна база");
    expect(source).toContain("Колекційні образи");
    expect(source).toContain("Free base");
    expect(source).toContain("Collectible looks");
    expect(source).toContain('const assistantToolIcons: Array<{');
    expect(source).toContain('const previewOrbitItems: Array<{');
    expect(source).toContain('{ key: "planning",');
    expect(source).toContain('{ key: "nutrition",');
    expect(source).toContain('{ key: "water",');
    expect(source).toContain('{ key: "health",');
    expect(source).toContain('{ key: "family",');
    expect(source).toContain('{ key: "reminders",');
    expect(source).toContain('{ key: "chat",');
    expect(source).toContain('{ key: "analytics",');
    expect(source).toContain('{ key: "safety",');
    expect(source).toContain("applyCompanionShopSelectionInCloud");
    expect(source).toContain('navigate("/coach?section=chat")');
    expect(source).not.toContain("comingSoon");
    expect(source).not.toContain("futureItem");
    expect(source).not.toContain("Available later");
  });

  it("bounds the companion collection on mobile and desktop instead of stretching its preview", () => {
    const source = readSource(COMPANION_SHOP_CARD_SOURCE_PATH);

    expect(source).toContain('data-companion-shop-mobile-collection-rail="true"');
    expect(source).toContain('data-companion-shop-tool-rail="true"');
    expect(source).toContain('p: { xs: 1, md: 3 }');
    expect(source).toContain('fontSize: { xs: 18, md: 24 }');
    expect(source).toContain('flexWrap={{ xs: "nowrap", sm: "wrap" }}');
    expect(source).toContain('maxHeight: { xs: "min(54vh, 560px)", md: "min(64vh, 680px)" }');
    expect(source).toContain('overflowY: "auto"');
    expect(source).toContain('xs: "repeat(2, minmax(0, 1fr))"');
    expect(source).toContain('lg: "190px minmax(0, 0.98fr) minmax(0, 1.02fr)"');
    expect(source).toContain('display: { xs: "flex", md: "grid" }');
    expect(source).toContain('minHeight: { xs: 320, sm: 430, lg: 620 }');
    expect(source).toContain('scrollSnapType: { xs: "x mandatory", md: "none" }');
  });

  it("keeps the companion shop as a dedicated route instead of a long inline drawer", () => {
    const appSource = readSource(APP_SOURCE_PATH);
    const coachSource = readSource(AI_COMPANION_PAGE_SOURCE_PATH);
    const profileSource = readSource("src/pages/ProfilePage.tsx");
    const shopPageSource = readSource("src/pages/CompanionShopPage.tsx");
    const shopEntrySource = readSource("src/features/profile/CompanionShopEntryCard.tsx");
    const onboardingSource = readSource("src/pages/onboarding/OnboardingAssistantPage.tsx");
    const onboardingTypesSource = readSource("src/pages/onboarding/types.ts");

    expect(appSource).toContain(`path="${COMPANION_SHOP_ROUTE}"`);
    expect(appSource).toContain("<CompanionShopPage />");
    expect(shopPageSource).toContain("CompanionShopCard");
    expect(shopEntrySource).toContain(`const SHOP_ROUTE = "${COMPANION_SHOP_ROUTE}"`);
    expect(shopEntrySource).toContain('data-companion-shop-entry="true"');
    expect(coachSource).toContain('resetKey="ai-companion:shop"');
    expect(coachSource).toContain("<CompanionShopEntryCard />");
    expect(profileSource).toContain("<CompanionShopEntryCard />");
    expect(coachSource).not.toContain("<CompanionShopCard />");
    expect(profileSource).not.toContain("<CompanionShopCard />");
    expect(onboardingSource).toContain("companionShopCatalog");
    expect(onboardingSource).toContain("freeAssistantAvatarItems");
    expect(onboardingSource).toContain("item.price === 0");
    expect(onboardingTypesSource).not.toContain("assistantAvatarOptions");
  });

  it("keeps the previous companion shop URL as a redirect instead of a dead 404", () => {
    const appSource = readSource(APP_SOURCE_PATH);

    expect(appSource).toContain(`path="${LEGACY_COMPANION_SHOP_ROUTE}"`);
    expect(appSource).toContain(`to="${COMPANION_SHOP_ROUTE}"`);
  });

  it("keeps large profile feature centers on dedicated mobile-safe routes", () => {
    const appSource = readSource(APP_SOURCE_PATH);
    const profileSource = readSource("src/pages/ProfilePage.tsx");
    const womenHealthPageSource = readSource("src/pages/WomenHealthPage.tsx");
    const remindersPageSource = readSource("src/pages/RemindersPage.tsx");
    const womenHealthEntrySource = readSource("src/features/profile/WomenHealthEntryCard.tsx");
    const reminderEntrySource = readSource("src/features/profile/ReminderCenterEntryCard.tsx");
    const homeSource = readSource("src/pages/HomePage.tsx");
    const navigationSource = readSource("src/app/navigation/appNavigation.ts");

    expect(appSource).toContain('path="/women-health"');
    expect(appSource).toContain("<WomenHealthPage />");
    expect(appSource).toContain('path="/reminders"');
    expect(appSource).toContain("<RemindersPage />");
    expect(womenHealthPageSource).toContain("WomenHealthOverviewCard");
    expect(remindersPageSource).toContain("ReminderManagementCard");
    expect(womenHealthEntrySource).toContain('const WOMEN_HEALTH_ROUTE = "/women-health"');
    expect(womenHealthEntrySource).toContain('data-women-health-entry-card="true"');
    expect(reminderEntrySource).toContain('const REMINDERS_ROUTE = "/reminders"');
    expect(reminderEntrySource).toContain('data-reminder-center-entry="true"');
    expect(profileSource).toContain("<WomenHealthEntryCard />");
    expect(profileSource).toContain("<ReminderCenterEntryCard />");
    expect(profileSource).not.toContain("<WomenHealthOverviewCard />");
    expect(profileSource).not.toContain("<ReminderManagementCard />");
    expect(homeSource).toContain('const WOMEN_HEALTH_ROUTE = "/women-health"');
    expect(homeSource).toContain('const REMINDERS_ROUTE = "/reminders"');
    expect(navigationSource).toContain('value: "/women-health"');
    expect(navigationSource).not.toContain('value: "/profile#women-health"');
  });

  it("does not let women-health competitor branding become product direction", () => {
    const source = collectSourceFiles(["src", "server"])
      .map((filePath) => readFileSync(filePath, "utf8"))
      .join("\n");

    expect(source).not.toMatch(/Flo-level|flo app/i);
  });

  it("keeps regular cloud recovery and account copy free from infrastructure jargon", () => {
    const userFacingSources = [
      "src/shared/components/BackendOfflineBanner.tsx",
      "src/shared/components/SessionRestoreFallback.tsx",
      PREMIUM_ACCESS_CARD_SOURCE_PATH,
      "src/features/profile/accountDataCardCopy.ts",
    ]
      .map(readSource)
      .join("\n");

    expect(userFacingSources).toContain("Хмарний сервіс");
    expect(userFacingSources).toContain("Usługa w chmurze");
    expect(userFacingSources).toContain("cloud service");
    expect(userFacingSources).toContain("protected sync");
    expect(userFacingSources).not.toContain("Cloud API");
    expect(userFacingSources).not.toContain("cloud server");
    expect(userFacingSources).not.toContain("Backend прокидається");
    expect(userFacingSources).not.toContain("Доступ керується сервером");
    expect(userFacingSources).not.toContain("zarządzany przez serwer");
    expect(userFacingSources).not.toContain("verified by the server");
  });

  it("keeps PWA update recovery copy user-facing", () => {
    const source = readSource("src/shared/components/PwaUpdateBanner.tsx");

    expect(source).toContain("останні виправлення");
    expect(source).toContain("najnowszych poprawek");
    expect(source).toContain("latest fixes");
    expect(source).not.toMatch(/stale cache|deployment|деплою|wdrożeniu/i);
  });

  it("keeps crash and lazy-section recovery copy user-facing", () => {
    const userFacingRecoverySources = [
      "src/shared/i18n/uk.ts",
      "src/shared/i18n/pl.ts",
      "src/shared/i18n/en.ts",
      "src/shared/language/index.tsx",
      "src/shared/ui/lazyModuleRecovery.ts",
      "src/pages/MealBuilderPage.tsx",
    ]
      .map(readSource)
      .join("\n");

    expect(userFacingRecoverySources).toContain("стабільний екран");
    expect(userFacingRecoverySources).toContain("stabilny ekran");
    expect(userFacingRecoverySources).toContain("stable screen");
    expect(userFacingRecoverySources).toContain("without signing you out");
    expect(userFacingRecoverySources).not.toMatch(
      /stale UI cache|old cache|cache UI|старий UI-кеш|старий кеш|stary cache|stary plik/i
    );
    expect(userFacingRecoverySources).not.toMatch(/old chunk|старий chunk|stary chunk/i);
  });

  it("keeps error boundary diagnostics user-facing", () => {
    const source = readSource("src/shared/components/ErrorBoundary.tsx");
    const recoveryCopy = [
      "src/shared/i18n/uk.ts",
      "src/shared/i18n/pl.ts",
      "src/shared/i18n/en.ts",
      "src/shared/language/index.tsx",
    ]
      .map(readSource)
      .join("\n");

    expect(source).toContain("recoveryDetailsLabel");
    expect(recoveryCopy).toContain("Деталі збережено для відновлення");
    expect(recoveryCopy).toContain("Szczegóły zapisano do naprawy");
    expect(recoveryCopy).toContain("Recovery details saved");
    expect(source).not.toContain('label="stale build"');
    expect(source).not.toContain("diagnostic.errorName}: ${this.state.diagnostic.message");
  });

  it("gates AI provider diagnostics away from the regular assistant settings", () => {
    const source = readSource(AI_COMPANION_PAGE_SOURCE_PATH);

    expect(source).toContain("canAccessAdminCenter(user?.role)");
    expect(source).toContain("const canSeeAssistantOperations");
    expect(source).toContain("canSeeAssistantOperations ? copy.operationsTitle : copy.readinessTitle");
    expect(source).toContain("Assistant readiness");
    expect(source).toContain("Gotowość asystenta");
    expect(source).toContain("Готовність помічника");
    expect(source).toContain("Team diagnostics");
    expect(source).toContain("Osobisty asystent");
    expect(source).toContain("Dostawcy AI");
    expect(source).toContain("Uwaga na wodę");
    expect(source).toContain("Особистий помічник");
    expect(source).toContain("Перевіримо прогрес");
    expect(source).toContain("Помічник Smart Nutrition");
    expect(source).not.toContain("Osobisty companion");
    expect(source).not.toContain("Providerzy AI");
    expect(source).not.toContain("Fokus na wodzie");
    expect(source).not.toContain("Nowy companion");
    expect(source).not.toContain("Особистий companion");
    expect(source).not.toContain("Новий companion");
    expect(source).not.toContain("Новий помічник");
    expect(source).not.toContain("Час перевірити прогрес");
    expect(source).not.toContain("М'який контроль");
    expect(source).not.toContain("ваш помічник");
    expect(source).not.toContain("Below you can see active providers");
    expect(source).not.toContain("Niżej widać aktywnych providerów");
    expect(source).not.toContain("Нижче видно активних провайдерів");
  });

  it("does not infer Telegram or cloud readiness from AI configuration", () => {
    const source = readSource(AI_COMPANION_PAGE_SOURCE_PATH);
    expect(source).not.toContain("Cloud і Telegram готові");
    expect(source).not.toContain("Cloud and Telegram ready");
    expect(source).toContain("copy.workerSyncChecking");
    expect(source).toContain('workerSyncReady: "AI налаштовано"');
  });

  it("keeps assistant growth and customization copy native in Ukrainian and Polish", () => {
    const source = [
      readSource("src/features/companion/CompanionProgressCard.tsx"),
      readSource("src/features/profile/AssistantCustomizationCard.tsx"),
      readSource("src/features/assistant/EcosystemPulse.tsx"),
      readSource("src/features/assistant/assistantWorkerTools.json"),
    ].join("\n");

    expect(source).toContain("Розвиток помічника");
    expect(source).toContain("Пам’ять і відповіді профілю");
    expect(source).toContain("Образ помічника");
    expect(source).toContain('data-assistant-customization-worker-card="true"');
    expect(source).toContain('data-assistant-customization-worker-toolbelt="true"');
    expect(source).toContain("Один AI-працівник для всього проєкту");
    expect(source).toContain("Telegram");
    expect(source).toContain("Тиск");
    expect(source).toContain("Rozwój asystenta");
    expect(source).toContain("Pamięć i odpowiedzi profilu");
    expect(source).toContain("Wygląd asystenta");
    expect(source).toContain("Assistant progress");
    expect(source).toContain("Memory and profile answers");
    expect(source).toContain("Assistant appearance");
    expect(source).not.toMatch(
      /Розвиток компаньйона|компаньйон отримав|Превʼю companion|Швидкий 2D|Живий 3D|Живий образ помічника|Rozwój companiona|companion dostał|Podgląd companion|Szybki 2D|Żywy 3D|Żywy wygląd asystenta|постійним companion|stałego companion|зв'язок з companion|więź z companion|Companion evolution|companion gets|companion bond|persistent companion|Living assistant look/
    );
  });

  it("keeps body progress copy native in Ukrainian and Polish", () => {
    const source = [
      readSource("src/features/profile/QuickWeightCheckInCard.tsx"),
      readSource("src/features/profile/WeightTrendCard.tsx"),
      readSource("src/features/profile/BodyWeeklyReportCard.tsx"),
      readSource("src/features/profile/MeasurementsCheckInCard.tsx"),
    ].join("\n");

    expect(source).toContain("Останні записи ваги");
    expect(source).toContain("AI-сигнал стабілізації ваги");
    expect(source).toContain("щотижневий запис");
    expect(source).toContain("Ostatnie zapisy wagi");
    expect(source).toContain("AI-sygnał stabilizacji wagi");
    expect(source).toContain("tygodniowy zapis");
    expect(source).not.toMatch(
      /Останні check-in|Перші два check-in|Ще немає weekly check-in|AI визначення plateau|сигнал plateau|Ostatnie check-iny|Pierwsze dwa check-iny|Brak zapisanych weekly check-in|Osobisty fokus asystenta|postęp companion|прогрес companion/
    );
  });
});
