import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSource = (path: string) => readFile(path, "utf8");

describe("auth and community visible error copy contract", () => {
  it("keeps reset and forgot password errors localized instead of rendering raw API text", async () => {
    const resetSource = await readSource("src/pages/ResetPasswordPage.tsx");
    const forgotSource = await readSource("src/pages/ForgotPasswordPage.tsx");

    expect(resetSource).toContain("AUTH_INVALID_RESET_TOKEN_KEY");
    expect(resetSource).toContain('t("auth.weakResetPassword")');
    expect(resetSource).not.toContain("setServerError(error.message)");
    expect(forgotSource).toContain('t("auth.forgotGenericError")');
    expect(forgotSource).not.toContain(": error.message");
  });

  it("keeps community action failures in product-language retry copy", async () => {
    const source = await readSource("src/features/community/communityDirectCopy.ts");
    expect(source).toContain("communityErrorCopy");
    expect(source).toContain("labels.saveFailed");
    expect(source).toContain("COMMUNITY_HANDLE_TAKEN");
    expect(source).not.toContain("error.message");
    expect(source).not.toContain("error.code}</");
  });

  it("keeps regular community actions localized instead of leaking English controls", async () => {
    const source = await readSource("src/features/community/communityDirectCopy.ts");
    expect(source).toContain('title: "Спільнота"');
    expect(source).toContain('title: "Społeczność"');
    expect(source).toContain('send: "Надіслати"');
    expect(source).toContain('send: "Wyślij"');
    expect(source).toContain('retry: "Повторити"');
    expect(source).toContain('retry: "Ponów"');
  });

  it("defaults to chats and opens learning explicitly without a second social screen", async () => {
    const source = await readSource("src/pages/CommunityPage.tsx");
    const hubIndex = source.indexOf("<CommunityHubCard />");
    const learningIndex = source.indexOf("<LearningHubCard />");

    expect(hubIndex).toBeGreaterThan(-1);
    expect(learningIndex).toBeGreaterThan(hubIndex);
    expect(source).toContain('searchParams.get("section") === "learning" ? "learning" : "community"');
    expect(source).toContain('section === "community" ? <CommunityHubCard />');
    expect(source).toContain("const LearningHubCard = lazy");
    expect(source).toContain("<SectionTabs");
    expect(source).not.toContain("AIMasterBlueprintPanel");
  });
});
