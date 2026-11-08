import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const readSource = (path: string) =>
  readFile(new URL(path, import.meta.url), "utf8");

describe("community report contract", () => {
  it("confirms a persisted report, not a private snapshot or moderator delivery claim", async () => {
    const source = await readSource("./CommunityReportDialog.tsx");
    expect(source).toContain("communityApi.report");
    expect(source).toContain("report.isSuccess");
    expect(source).toContain("copy.reportSaved");
    expect(source).toContain("clientMessageId");
    expect(source).not.toContain("reportCommunityContent");
    expect(source).not.toContain("submitContentReport");
  });

  it("keeps the mobile community header compact", async () => {
    const source = await readSource("./CommunityHubCard.tsx");

    expect(source).toContain("window.visualViewport");
    expect(source).toContain("<Dialog open fullScreen");
    expect(source).toContain("safe-area-inset-top");
    expect(source).toContain("minmax(0,2fr)");
    expect(source).not.toContain("sendDirectMessage");
    expect(source).not.toContain("applyCommunityActionInCloud");
  });
});
