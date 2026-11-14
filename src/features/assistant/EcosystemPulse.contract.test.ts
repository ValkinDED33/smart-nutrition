import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSource = (path: string) => readFile(path, "utf8");

describe("EcosystemPulse contract", () => {
  it("keeps the project-wide magic layer read-only and connected to canonical state", async () => {
    const source = await readSource(
      "src/features/assistant/EcosystemPulse.tsx",
    );

    expect(source).toContain("selectTodayMealItems");
    expect(source).toContain("state.water");
    expect(source).toContain("state.companion");
    expect(source).toContain("state.profile.assistant");
    expect(source).not.toContain("companionProgressCardModel");
    expect(source).not.toContain("dispatch(");
    expect(source).not.toContain("localStorage");
  });

  it("keeps localized assistant pulse copy free from mixed companion jargon", async () => {
    const source = await readSource(
      "src/features/assistant/EcosystemPulse.tsx",
    );

    expect(source).toContain("зв'язок з помічником");
    expect(source).toContain("więź z asystentem");
    expect(source).not.toContain("зв'язок з companion");
    expect(source).not.toContain("więź z companion");
  });

  it("surfaces the ecosystem pulse on key product areas", async () => {
    const pages = [
      "src/pages/ProgressPage.tsx",
      "src/pages/ProfilePage.tsx",
      "src/pages/AiCompanionPage.tsx",
      "src/pages/RecipesPage.tsx",
    ];

    await Promise.all(
      pages.map(async (path) => {
        const source = await readSource(path);

        expect(source).toContain("EcosystemPulse");
        expect(source).toContain("assistantHint=");
      }),
    );
    const food = await readSource("src/pages/MealBuilderPage.tsx");
    const command = await readSource("src/features/meal/FoodCommandCenter.tsx");
    expect(food).toContain("<FoodCommandCenter");
    expect(command).toContain("state.profile.assistant");
    expect(command).toContain("variant={assistant.companionKind}");
    expect(command).toContain("addProductIntakeToCloud");
  });

  it("keeps shared assistant access in the layout without crowding private conversations", async () => {
    const page = await readSource("src/pages/CommunityPage.tsx");
    const layout = await readSource("src/app/layouts/AppLayout.tsx");
    expect(page).toContain("<CommunityHubCard />");
    expect(page).not.toContain("AIMasterBlueprintPanel");
    expect(layout).toContain("<GlobalAssistantLayer />");
  });

  it("keeps admin center on the live assistant worker instead of the old blueprint helper", async () => {
    const source = await readSource(
      "src/features/platform/AdminCenterCard.tsx",
    );

    expect(source).toContain("EcosystemPulse");
    expect(source).toContain('focus="admin"');
    expect(source).toContain('data-admin-ai-worker-panel="true"');
    expect(source).toContain('data-admin-ai-worker-action-rail="true"');
    expect(source).toContain('data-admin-mobile-stats-rail="true"');
    expect(source).toContain('data-admin-mobile-moderation-rail="true"');
    expect(source).toContain('data-admin-mobile-user-health-rail="true"');
    expect(source).toContain('data-admin-mobile-system-rail="true"');
    expect(source).toContain("ADMIN_MOBILE_RAIL");
    expect(source).not.toContain("<AIMasterBlueprintPanel");
  });

  it("keeps the retired water route redirected to the canonical progress surface", async () => {
    const source = await readSource("src/App.tsx");

    expect(source).toContain('path="/water"');
    expect(source).toContain('to="/progress?section=water"');
  });
});
