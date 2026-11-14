import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSource = (path: string) =>
  readFile(new URL(path, import.meta.url), "utf8");

describe("Smart Nutrition visual system coverage", () => {
  it("keeps product pages on the shared living AI worker ecosystem pulse", async () => {
    const [
      assistantPage,
      communityPage,
      foodPage,
      profilePage,
      progressPage,
      recipesPage,
      ecosystemPulse,
      companionPage,
      assistantWorkerTools,
    ] = await Promise.all([
      readSource("../../pages/AiCompanionPage.tsx"),
      readSource("../../pages/CommunityPage.tsx"),
      readSource("../../pages/MealBuilderPage.tsx"),
      readSource("../../pages/ProfilePage.tsx"),
      readSource("../../pages/ProgressPage.tsx"),
      readSource("../../pages/RecipesPage.tsx"),
      readSource("../../features/assistant/EcosystemPulse.tsx"),
      readSource("../../pages/AiCompanionPage.tsx"),
      readSource("../../features/assistant/assistantWorkerTools.json"),
    ]);

    expect(assistantPage).toContain('assistantHint={<EcosystemPulse focus="assistant" />}');
    expect(communityPage).toContain("<PageShell title={copy.title} compact>");
    expect(communityPage).toContain("<CommunityHubCard />");
    expect(foodPage).toContain("workspace");
    expect(foodPage).toContain("<FoodCommandCenter");
    const foodWorker = await readSource("../../features/meal/FoodCommandCenter.tsx");
    expect(foodWorker).toContain('data-food-command-assistant-worker="true"');
    expect(foodWorker).toContain("state.profile.assistant");
    expect(profilePage).toContain('assistantHint={<EcosystemPulse focus="profile" />}');
    expect(progressPage).toContain('assistantHint={<EcosystemPulse focus="progress" />}');
    expect(recipesPage).toContain('assistantHint={<EcosystemPulse focus="recipes" />}');
    expect(ecosystemPulse).toContain("AssistantAvatar");
    expect(ecosystemPulse).toContain("selectTodayMealItems");
    expect(ecosystemPulse).toContain("state.water");
    expect(ecosystemPulse).toContain('data-ai-worker-pulse="true"');
    expect(ecosystemPulse).toContain('data-ai-worker-pulse-tools="true"');
    const ecosystemPulseContract = [ecosystemPulse, assistantWorkerTools].join("\n");

    expect(ecosystemPulseContract).toContain("Telegram");
    const tools = JSON.parse(assistantWorkerTools) as Array<{ id: string; route: string; title: { en: string } }>;
    expect(tools.find((tool) => tool.id === "health")).toMatchObject({ route: "/progress?section=body", title: { en: "Pressure and pulse" } });
    expect(tools.find((tool) => tool.id === "activity")).toMatchObject({ route: "/progress?section=weight", title: { en: "Weight and progress" } });
    expect(ecosystemPulseContract).toContain("Family");
    expect(companionPage).toContain('className="sn-companion-panel"');
    expect(companionPage).toContain("var(--sn-on-companion-muted)");
  });

  it("keeps food and profile detail panels theme-aware", async () => {
    const sources = await Promise.all([
      readSource("../../features/meal/FoodCommandCenter.tsx"),
      readSource("../../features/meal/PhotoMealAssistant.tsx"),
      readSource("../../features/meal/ProductNutritionFacts.tsx"),
      readSource("../../features/profile/ProfileForm.tsx"),
      readSource("../../features/meal/MealDayOverview.tsx"),
      readSource("../../features/meal/MealEntryEditorPanel.tsx"),
      readSource("../../features/meal/SmartRecommendations.tsx"),
      readSource("../../features/profile/AccountDataCard.tsx"),
      readSource("../../features/profile/MotivationHubCard.tsx"),
      readSource("../../features/profile/CompanionShopCard.tsx"),
      readSource("../../features/platform/AdminCenterCard.tsx"),
    ]);

    for (const source of sources) {
      expect(source).toContain("sn-premium-panel");
    }

    expect(sources.join("\n")).not.toContain("rgba(248,250,252,0.86)");
    expect(sources.join("\n")).not.toContain("rgba(255,255,255,0.94)");
    expect(sources.join("\n")).not.toContain("rgba(240,253,250,0.55)");
    expect(sources.join("\n")).not.toContain("rgba(254,242,242,0.72)");
    const learning = await readSource("../../features/education/LearningHubCard.tsx");
    expect(learning).toContain('color="text.secondary"');
    expect(learning).toContain('data-learning-action-path="true"');
    expect(learning).not.toContain("activeTopic.score");
    expect(learning).not.toContain("LinearProgress");
  });

  it("keeps the application shell mobile-safe and token-driven", async () => {
    const source = await readSource("../../app/layouts/AppLayout.tsx");

    expect(source).toContain('minHeight: "100dvh"');
    expect(source).toContain("var(--sn-brand-gradient)");
    expect(source).toContain("var(--sn-border-soft)");
    expect(source).toContain("env(safe-area-inset-bottom");
    expect(source).not.toContain('border: "1px solid rgba(20, 33, 61, 0.08)"');
  });

  it("keeps admin user cards useful instead of status-only", async () => {
    const source = await readSource("../../features/platform/AdminCenterCard.tsx");

    expect(source).toContain("accountCreated");
    expect(source).toContain("lastSession");
    expect(source).toContain("hasActiveSession");
    expect(source).toContain("usersOnline");
    expect(source).toContain("usersPanelTitle");
    expect(source).toContain("attentionUsers");
    expect(source).toContain("protectedUsers");
    expect(source).toContain("emailConfirmed");
    expect(source).toContain("bannedAt");
    expect(source).toContain("banReason");
  });
});
