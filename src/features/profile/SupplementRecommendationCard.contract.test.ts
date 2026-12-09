import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("supplement safety boundary", () => {
  it("does not retain a generator for unprescribed supplement schedules", () => {
    expect(existsSync("src/features/profile/supplementRecommendationModel.ts")).toBe(false);
    const source = readFileSync("src/features/profile/SupplementRecommendationCard.tsx", "utf8");
    expect(source).not.toMatch(/createRemoteReminder|dispatchReminderUpserted|buildSupplementRecommendations|useSelector|confidence|noBlockers/);
    expect(source).not.toMatch(/@shared\/api|@features\/meal|setTimeout|localStorage/);
    expect(source).toContain("supplementSafetyCopy[appLanguage]");
  });

  it("keeps one canonical organizer entry around the non-prescriptive explanation", () => {
    const profile = readFileSync("src/pages/ProfilePage.tsx", "utf8");
    expect(profile.match(/<ReminderCenterEntryCard>/g)).toHaveLength(1);
    expect(profile).toMatch(/<ReminderCenterEntryCard>\s*<SupplementRecommendationCard\s*\/>\s*<\/ReminderCenterEntryCard>/);
    const entry = readFileSync("src/features/profile/ReminderCenterEntryCard.tsx", "utf8");
    expect(entry).toContain('const REMINDERS_ROUTE = "/reminders"');
    expect(entry).toContain("{children}");
  });
});
