import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

describe("release lint scope", () => {
  it.each([
    ["logs/master-audit-snapshot/src/pages/ProfilePage.tsx", true],
    [".codex/local-runtime/fixture.ts", true],
    ["src/pages/ProfilePage.tsx", false],
    ["src/pages/ProfilePage.navigation.test.tsx", false],
    ["contracts/onboardingDraft.mjs", false],
    ["server/services/stateService.mjs", false],
  ])("keeps the expected ignore boundary for %s", async (file, ignored) => {
    expect(await eslint.isPathIgnored(file)).toBe(ignored);
  });
});
