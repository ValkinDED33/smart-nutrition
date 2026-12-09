import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import {
  resolveGlobalAssistantAvatarRenderMode,
  resolveGlobalAssistantDisplayAction,
  resolveGlobalAssistantLayerModel,
  shouldHideAssistantLayer,
} from "./globalAssistantLayerModel";

const COMMUNITY_ROUTE = "/community";
const PROFILE_ROUTE = "/profile";
const COACH_ROUTE = "/coach";
const MEALS_ROUTE = "/meals";
const GLOBAL_ASSISTANT_LAYER_SOURCE = "./GlobalAssistantLayer.tsx";
const APP_LAYOUT_SOURCE = "../app/layouts/AppLayout.tsx";

const resolveModel = (pathname: string) =>
  resolveGlobalAssistantLayerModel(pathname, {
    viewport: "desktop",
    inputFocused: false,
    prefersReducedMotion: false,
  });

const resolveMobileModel = (pathname: string) =>
  resolveGlobalAssistantLayerModel(pathname, {
    viewport: "mobile",
    inputFocused: false,
    prefersReducedMotion: false,
  });

describe("GlobalAssistantLayer", () => {
  it("opens the dense left-hand activity pill towards the content instead of beyond the viewport", async () => {
    const source = await readFile(new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url), "utf8");
    expect(source).toContain('right: isDenseMobileCompanion ? { xs: "auto", md: companionSize - 8 } : companionSize - 8');
    expect(source).toContain('left: isDenseMobileCompanion ? { xs: companionSize - 8, md: "auto" } : "auto"');
  });
  it("is guarded at the app shell so auth and onboarding forms never mount the floating worker", async () => {
    const source = await readFile(
      new URL(APP_LAYOUT_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain("shouldHideAssistantLayer(location.pathname)");
    expect(source).toContain("{!hideGlobalAssistantLayer ? (");
    expect(source).toContain("<GlobalAssistantLayer />");
  });

  it("does not import the 3D assistant runtime from the global shell", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).not.toContain("@features/assistant-3d");
    expect(source).not.toContain("renderMode=");
  });

  it("keeps visible global assistant copy free from coach/focus jargon", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain("Головне на день");
    expect(source).toContain("Відкрити помічника");
    expect(source).toContain("Kierunek dnia");
    expect(source).toContain("Otwórz asystenta");
    expect(source).toContain("Today’s direction");
    expect(source).toContain("Open assistant");
    expect(source).not.toContain("Відкрити коуча");
    expect(source).not.toContain("Fokus na dzień");
    expect(source).not.toContain("Otwórz coacha");
    expect(source).not.toContain('chip: "coach"');
    expect(source).not.toContain("Daily focus");
    expect(source).not.toContain("Open coach");
  });

  it("connects living assistant notices to real cloud sync state", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain("state.auth.syncStatus");
    expect(source).toContain("state.auth.syncToast");
    expect(source).toContain("state.auth.syncOutbox.pendingChanges");
    expect(source).toContain('recentError: syncStatus === "error" || syncOutboxPendingChanges > 0');
    expect(source).toContain('recentSuccess: syncToast?.kind === "retry-success"');
    expect(source).not.toContain("recentError: false");
    expect(source).not.toContain("recentSuccess: false");
  });

  it("keeps the global assistant alive without covering active input work", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain("useAssistantPointerLookOffset");
    expect(source).toContain("window.addEventListener(\"pointermove\"");
    expect(source).toContain("window.requestAnimationFrame");
    expect(source).toContain("enabled: presence.allowMotion && !inputFocused && !prefersReducedMotion");
    expect(source).toContain("const shouldPauseForTyping =");
    expect(source).toContain("shouldPauseForTyping ||");
    expect(source).toContain("const [dockExpanded, setDockExpanded] = useState(false);");
    expect(source).toContain('data-global-assistant-collapse="true"');
    expect(source).toContain("display: dockExpanded ? \"block\" : \"none\"");
    expect(source).toContain("lookOffset={assistantLookOffset}");
  });

  it("surfaces the global assistant as a project worker with real tools", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain('data-global-assistant-worker-chip="true"');
    expect(source).toContain('data-global-assistant-toolbelt="true"');
    expect(source).toContain('data-global-assistant-command-dock="true"');
    expect(source).toContain("commandDock");
    expect(source).toContain("commandDockLabel");
    expect(source).toContain("global_assistant_command_opened");
    expect(source).toContain('data-global-assistant-command={command.route}');
    expect(source).toContain('data-global-assistant-working-state="true"');
    expect(source).toContain('data-global-ai-worker-button="true"');
    expect(source).toContain('data-global-ai-worker-roaming="true"');
    expect(source).toContain('data-global-ai-worker-activity-pill="true"');
    expect(source).toContain('data-global-ai-worker-orbit="true"');
    expect(source).toContain('data-global-ai-worker-task-node="true"');
    expect(source).toContain("AI-працівник");
    expect(source).toContain("Pracownik AI");
    expect(source).toContain("AI worker");
    expect(source).toContain("assistantWorkerTools");
    expect(source).toContain("getAssistantWorkerToolText");
    expect(source).toContain("workerActivities");
    expect(source).toContain("orbitLabels");
    expect(source).toContain("getGlobalAssistantOrbitIcon");
    expect(source).toContain("getGlobalAssistantOrbitPosition");
    expect(source).toContain("ScanLine");
    expect(source).toContain("HeartPulse");
    expect(source).toContain("/meals?mode=barcode");
    expect(source).toContain("/meals?mode=photo");
    expect(source).toContain("/women-health");
  });

  it("lets public auth surfaces guide themselves and keeps the global layer unmounted on forms", () => {
    ["/login", "/register", "/reset-password", "/verify-email"].forEach(
      (pathname) => {
        expect(shouldHideAssistantLayer(pathname)).toBe(true);
        expect(resolveModel(pathname)).toMatchObject({
          area: "auth",
          presence: expect.objectContaining({
            visible: false,
            mode: "hidden",
            reason: "public-auth-surface-guides-itself",
            allowSpeechBubble: false,
          }),
          isVisibleOnAuthenticatedRoute: false,
        });
        expect(resolveMobileModel(pathname)).toMatchObject({
          area: "auth",
          presence: expect.objectContaining({
            visible: false,
            mode: "hidden",
            reason: "public-auth-surface-guides-itself",
            allowSpeechBubble: false,
          }),
        });
      }
    );

    expect(shouldHideAssistantLayer("/onboarding")).toBe(true);
    expect(shouldHideAssistantLayer("/onboarding/name")).toBe(true);
    expect(shouldHideAssistantLayer("/onboarding/women-health")).toBe(true);
    expect(resolveModel("/onboarding").isVisibleOnAuthenticatedRoute).toBe(false);
  });

  it("is visible on authenticated product routes", () => {
    expect(resolveModel("/dashboard").isVisibleOnAuthenticatedRoute).toBe(true);
    expect(resolveModel("/progress").isVisibleOnAuthenticatedRoute).toBe(true);
  });

  it("does not cover the composer in private community conversations", () => {
    expect(shouldHideAssistantLayer("/community")).toBe(true);
    expect(shouldHideAssistantLayer("/dashboard")).toBe(false);
  });

  it("resolves meals area and action from the assistant manifest", () => {
    const model = resolveModel(MEALS_ROUTE);

    expect(model.area).toBe("meals");
    expect(model.primaryCapability?.id).toBe("meal-helper");
    expect(model.duties).toEqual(
      expect.arrayContaining(["suggest", "analyze", "warn"])
    );
    expect(model.defaultAction).toEqual({
      label: "Add or review food",
      route: MEALS_ROUTE,
    });
  });

  it("uses area-specific action routes instead of always routing to coach", () => {
    expect(resolveModel(COMMUNITY_ROUTE).defaultAction?.route).toBe(COMMUNITY_ROUTE);
    expect(resolveModel(PROFILE_ROUTE).defaultAction?.route).toBe(PROFILE_ROUTE);
    expect(resolveModel(COACH_ROUTE).defaultAction?.route).toBe(COACH_ROUTE);
  });

  it("uses coach fallback when the manifest action points to the current page", () => {
    const action = resolveGlobalAssistantDisplayAction(COMMUNITY_ROUTE, {
      label: "Open community",
      route: COMMUNITY_ROUTE,
    });

    expect(action).toEqual({
      label: "Open community",
      route: COACH_ROUTE,
      usesCoachFallback: true,
    });
  });

  it("keeps community compact so it does not cover content cards", () => {
    const model = resolveModel(COMMUNITY_ROUTE);

    expect(model.presence.mode).toBe("compact");
    expect(model.presence.allowSpeechBubble).toBe(false);
    expect(model.displayAction?.route).toBe(COACH_ROUTE);
    expect(model.avatarRenderMode).toBe("2d");
  });

  it("keeps every global assistant surface on the 2D avatar contract", () => {
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "mobile",
        presenceMode: "compact",
      })
    ).toBe("2d");
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "tablet",
        presenceMode: "compact",
      })
    ).toBe("2d");
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "desktop",
        presenceMode: "compact",
      })
    ).toBe("2d");
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "desktop",
        presenceMode: "bubble",
      })
    ).toBe("2d");
  });

  it("uses the free robot as the public global assistant default", async () => {
    const source = await readFile(
      new URL(GLOBAL_ASSISTANT_LAYER_SOURCE, import.meta.url),
      "utf8"
    );

    expect(source).toContain('const companionKind = user ? assistant.companionKind : "robot";');
    expect(source).not.toContain('const companionKind = user ? assistant.companionKind : "dragon";');
  });

  it("keeps global assistant avatars lightweight while the user is editing inputs", () => {
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "mobile",
        presenceMode: "compact",
        inputFocused: true,
      })
    ).toBe("2d");
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "desktop",
        presenceMode: "bubble",
        inputFocused: true,
      })
    ).toBe("2d");
    expect(
      resolveGlobalAssistantAvatarRenderMode({
        viewport: "tablet",
        presenceMode: "bubble",
      })
    ).toBe("2d");
  });
});
