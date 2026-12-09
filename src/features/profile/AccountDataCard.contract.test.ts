import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { accountCopy } from "./accountDataCardCopy";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(__dirname, "AccountDataCard.tsx"), "utf8");
const telegramConnectionSource = readFileSync(
  path.join(__dirname, "TelegramConnectionCard.tsx"),
  "utf8"
);
const profilePageSource = readFileSync(
  path.join(__dirname, "../../pages/ProfilePage.tsx"),
  "utf8"
);

describe("AccountDataCard production UX contracts", () => {
  it("does not report Telegram link creation as a confirmed connection", () => {
    expect(telegramConnectionSource).toContain(
      'setNotice({ type: "info", message: copy.telegramConnectPending });'
    );
    expect(source).not.toContain("telegramConnectSuccess");
    expect(telegramConnectionSource).not.toContain("telegramConnectSuccess");
  });

  it("keeps Telegram pending copy separate from confirmed connected copy", () => {
    Object.values(accountCopy).forEach((copy) => {
      expect(copy.telegramConnectPending).toBeTruthy();
      expect(copy.telegramConnectPending.toLowerCase()).not.toMatch(
        /connected|polaczono|підключено/
      );
      expect(copy.telegramConnected).not.toBe(copy.telegramConnectPending);
    });
  });

  it("keeps operational account details away from regular profile settings", () => {
    expect(source).toContain("canAccessAdminCenter(user?.role)");
    expect(source).toContain("operational && canAccessAdminCenter(user?.role)");
    expect(source).toContain("if (!canSeeOperationalDetails || !ownerId)");
    expect(source).toContain("getRemoteAccountBackups(ownerId, controller.signal)");
    expect(source).toContain("return undefined;");
    expect(source).toContain("const backupsLoading = canSeeOperationalDetails && backups === null");
    expect(source).toContain("{canSeeOperationalDetails && (");
    expect(source).toContain("runtimeLabels.provider");
    expect(source).toContain("{copy.backupsTitle}");
  });

  it("discards private account state and pending operations on identity changes", () => {
    expect(source).toContain("<AccountDataContent key={`${user.id}:${user.role}:${operational}`} operational={operational} />");
    expect(source).toContain("request.abort()");
    expect(source).toContain("deleteAccount(user.email, user.id, controller.signal)");
    expect(source).toContain("logoutEverywhere(user.id, controller.signal)");
    expect(source).toContain("exportRemoteAccountData(user.id, controller.signal)");
    expect(source).toContain("copy.backupRefresh");
  });

  it("shows Telegram connect entrypoint in the first profile section for existing users", () => {
    expect(profilePageSource).toContain("const TelegramConnectionCard = lazy");
    expect(profilePageSource).toContain('data-telegram-entrypoint="true"');
    expect(profilePageSource).toContain("copy.telegramEntryAction");
    expect(profilePageSource).toContain('to="/profile#telegram-connect"');
    expect(telegramConnectionSource).toContain('id="telegram-connect"');
    expect(profilePageSource).toContain("<TelegramConnectionCard />");
    expect(profilePageSource.indexOf("<TelegramConnectionCard />")).toBeGreaterThan(
      profilePageSource.indexOf("<ProfileSectionTabs")
    );
    expect(profilePageSource).toContain('id: "telegram"');
    expect(profilePageSource).toContain('aliases: ["telegram-connect"]');
    expect(telegramConnectionSource).toContain("createTelegramConnectLink");
    expect(telegramConnectionSource).toContain("getRemoteTelegramStatus");
    expect(telegramConnectionSource).toContain("disconnectTelegram");
  });

  it("keeps the profile landing header compact on mobile", () => {
    const sectionTabsSource = readFileSync(
      path.join(__dirname, "ProfileSectionTabs.tsx"),
      "utf8"
    );

    expect(profilePageSource).toContain("p: { xs: 1.25, md: 2 }");
    expect(profilePageSource).toContain("width: 56, height: 56, flexShrink: 0");
    expect(profilePageSource).toContain('flexWrap={{ xs: "nowrap", sm: "wrap" }}');
    expect(profilePageSource).toContain('overflowX: { xs: "auto", sm: "visible" }');
    expect(profilePageSource).toContain('direction={{ xs: "row", sm: "row" }}');
    expect(profilePageSource).toContain('display: { xs: "none", md: "block" }');
    expect(sectionTabsSource).toContain("spacing={{ xs: 1.25, md: 2.5 }}");
  });

  it("uses one profile section navigation and links to canonical progress instead of repeating reports", () => {
    const tabsIndex = profilePageSource.indexOf("<ProfileSectionTabs");
    const blueprintIndex = profilePageSource.indexOf("<AIMasterBlueprintPanel");

    expect(tabsIndex).toBeGreaterThan(-1);
    expect(blueprintIndex).toBe(-1);
    expect(profilePageSource).toContain('to="/progress?section=body"');
    expect(profilePageSource).toContain('to="/progress?section=weight"');
    expect(profilePageSource).toContain('to="/progress?section=trends"');
    expect(profilePageSource).not.toMatch(/<WeightTrendCard|<MeasurementsCheckInCard|<BodyProgressPhotosCard|<BodyWeeklyReportCard|<DailyHistoryExplorer/);
    expect(profilePageSource).toContain('"meal-overview", copy.mealOverview');
  });

  it("keeps Telegram connection logic in one canonical profile component", () => {
    expect(source).not.toContain("createTelegramConnectLink");
    expect(source).not.toContain("getRemoteTelegramStatus");
    expect(source).not.toContain("disconnectTelegram");
    expect(telegramConnectionSource).toContain("createTelegramConnectLink");
    expect(telegramConnectionSource).toContain("getRemoteTelegramStatus");
    expect(telegramConnectionSource).toContain("disconnectTelegram");
  });
});
