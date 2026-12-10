// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RootState } from "@app/store";
import type { UserRole } from "@domain/user/types";
import { canAccessAdminCenter, canReviewReports } from "@domain/user/roles";
import { AppThemeProvider } from "@shared/theme/AppThemeProvider";
import { getPlatformAccessOverview, getAdminPlatformStats, listAdminUsers } from "@shared/api/platform";
import { exportRemoteAccountData, getRemoteAccountBackups, getRemoteAccountBackup } from "@shared/api/auth";
import { getAssistantRuntimeStatus } from "@shared/api/assistant";
import { retryCloudSync, pullLatestCloudSnapshot } from "@features/auth/authSlice";
import { AccountDataCard } from "@features/profile/AccountDataCard";
import { accountCopy } from "@features/profile/accountDataCardCopy";
import { CloudSyncStatusCard } from "@features/profile/CloudSyncStatusCard";
import SyncStatusChip from "@widgets/SyncStatusChip";
import { AdminCenterCard } from "./AdminCenterCard";
import { AssistantOperationsPanel } from "./AssistantOperationsPanel";

const QA_SYNC_TIMESTAMP = vi.hoisted(() => "2026-11-16T10:00:00.000Z");
const QA_MODEL_ID = "qa-model-id";

const fixture = vi.hoisted(() => ({
  language: "uk",
  auth: { user: { id: "presentation-user", name: "Presentation QA", email: "presentation@example.test", role: "USER" as UserRole },
    isAuthenticated: true, syncStatus: "synced", lastSyncedAt: QA_SYNC_TIMESTAMP as string | null,
    syncError: null as string | null, syncOutbox: { pendingChanges: 0, firstQueuedAt: null },
    cloudMeta: { lastWriterDeviceId: "other-device-987654" } },
  dispatch: vi.fn(),
}));
vi.mock("react-redux", () => ({ useDispatch: () => fixture.dispatch,
  useSelector: (selector: (state: RootState) => unknown) => selector({ auth: fixture.auth } as unknown as RootState) }));
vi.mock("@app/store", () => ({ resetAppState: () => ({ type: "app/reset" }) }));
vi.mock("@features/auth/authSlice", () => ({ retryCloudSync: vi.fn(() => ({ type: "qa/retry" })), pullLatestCloudSnapshot: vi.fn(() => ({ type: "qa/pull" })) }));
vi.mock("@shared/language", () => ({ useLanguage: () => ({ appLanguage: fixture.language }) }));
vi.mock("@features/assistant/EcosystemPulse", () => ({ EcosystemPulse: () => null }));
vi.mock("./AdminReportsPanel", () => ({ AdminReportsPanel: () => null }));
vi.mock("@shared/lib/remoteDevice", () => ({ getRemoteDeviceId: () => "this-device", resolveRemoteWriterOwnership: () => "other-device", formatRemoteDeviceSuffix: () => "987654" }));
vi.mock("@shared/api/assistant", () => ({ getAssistantRuntimeStatus: vi.fn() }));
vi.mock("@shared/api/platform", async (original) => ({ ...await original<typeof import("@shared/api/platform")>(),
  getPlatformAccessOverview: vi.fn(), getAdminPlatformStats: vi.fn(), listAdminUsers: vi.fn() }));
vi.mock("@shared/api/auth", async (original) => ({ ...await original<typeof import("@shared/api/auth")>(),
  getAuthRuntimeInfo: () => ({ supportsDataExport: true, supportsSessionRevocation: true, supportsAccountDeletion: true }),
  getRemoteAccountBackups: vi.fn(), getRemoteAccountBackup: vi.fn(), exportRemoteAccountData: vi.fn(),
  deleteAccount: vi.fn(), logoutEverywhere: vi.fn() }));

let root: Root, container: HTMLDivElement;
beforeEach(() => {
  fixture.language = "uk";
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div"); document.body.appendChild(container); root = createRoot(container);
  fixture.auth.user.role = "USER"; fixture.auth.syncStatus = "synced"; fixture.auth.lastSyncedAt = QA_SYNC_TIMESTAMP;
  fixture.auth.syncOutbox.pendingChanges = 0; fixture.auth.syncError = null;
  vi.mocked(getRemoteAccountBackups).mockResolvedValue([]);
  vi.mocked(getPlatformAccessOverview).mockImplementation(async () => ({ role: fixture.auth.user.role,
    twoFactorEnabled: false, twoFactorRequired: false,
    permissions: { accessAdminCenter: canAccessAdminCenter(fixture.auth.user.role), reviewReports: canReviewReports(fixture.auth.user.role),
      moderateContent: false, reviewCatalog: false, manageModerators: false, manageAdmins: false, banUsers: false, manageSystem: false, viewAuditLogs: false } }));
  vi.mocked(getAssistantRuntimeStatus).mockResolvedValue({ configured: true, fallbackEnabled: false, providerCount: 1,
    model: QA_MODEL_ID, baseUrl: null, primaryProviderId: "qa-provider", primaryProviderLabel: "QA Provider", memoryMessageLimit: 10, retryCooldownMs: 0,
    providers: [{ id: "qa-provider", label: "QA Provider", model: QA_MODEL_ID, baseUrl: null, priority: 1, primary: true,
      coolingDown: false, coolingDownUntil: null, lastAttemptedAt: null, lastSuccessAt: null, lastFailureAt: null,
      consecutiveFailures: 0, lastError: null, lastErrorCode: null, lastErrorStatus: null }] });
});
afterEach(async () => {
  await act(async () => root.unmount()); container.remove(); vi.clearAllMocks(); vi.restoreAllMocks(); vi.unstubAllGlobals();
});
const render = async (node: ReactNode) => act(async () => root.render(<AppThemeProvider><MemoryRouter>{node}</MemoryRouter></AppThemeProvider>));
const click = async (element: Element) => act(async () => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
const button = (label: string) => {
  const match = Array.from(document.querySelectorAll<HTMLButtonElement>("button")).find((item) => item.textContent === label);
  if (!match) throw new Error(`Button not found: ${label}`);
  return match;
};

describe("user and admin presentation boundaries", () => {
  it.each([
    ["uk", "Фото-аналіз", "Дані недоступні", "Це не означає, що аналізів не було."],
    ["pl", "Analiza zdjęć", "Dane niedostępne", "Nie oznacza to braku analiz."],
    ["en", "Photo analysis", "Data unavailable", "This does not mean no analyses took place."],
  ])("distinguishes unavailable photo statistics from zero in %s", async (language, label, unavailable, explanation) => {
    fixture.language = language; fixture.auth.user.role = "ADMIN";
    vi.mocked(getPlatformAccessOverview).mockResolvedValue({ role: "ADMIN", twoFactorEnabled: false, twoFactorRequired: false,
      permissions: { accessAdminCenter: true, manageSystem: true, reviewReports: false, moderateContent: false,
        reviewCatalog: false, manageModerators: false, manageAdmins: false, banUsers: false, viewAuditLogs: false } });
    vi.mocked(getAdminPlatformStats).mockResolvedValue({ usersTotal: 3, usersActive: 3, usersOnline: 1, usersNewThisWeek: 3,
      usersBanned: 0, aiRequestsTotal: 12, productsTotal: 5, productsPending: 0, reportsOpen: 0, suspiciousAccounts: 0, photoAnalysesTotal: null });
    await render(<AdminCenterCard />);
    await click(button(language === "uk" ? "Статистика" : language === "pl" ? "Statystyka" : "Stats"));
    const card = [...container.querySelector('[data-admin-mobile-stats-rail]')!.children].find((node) => node.firstElementChild?.textContent === label);
    expect(card?.lastElementChild?.textContent).toBe(unavailable);
    expect(container.textContent).toContain(explanation);
    expect(container.querySelector('[data-admin-mobile-moderation-rail]')?.textContent).toContain(unavailable);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
  });
  it.each([0, 7])("preserves a future authoritative photo count of %s instead of marking it unavailable", async (count) => {
    fixture.language = "en"; fixture.auth.user.role = "ADMIN";
    vi.mocked(getPlatformAccessOverview).mockResolvedValue({ role: "ADMIN", twoFactorEnabled: false, twoFactorRequired: false,
      permissions: { accessAdminCenter: true, manageSystem: true, reviewReports: false, moderateContent: false,
        reviewCatalog: false, manageModerators: false, manageAdmins: false, banUsers: false, viewAuditLogs: false } });
    vi.mocked(getAdminPlatformStats).mockResolvedValue({ usersTotal: 3, usersActive: 3, usersOnline: 1, usersNewThisWeek: 3,
      usersBanned: 0, aiRequestsTotal: 12, productsTotal: 5, productsPending: 0, reportsOpen: 0, suspiciousAccounts: 0, photoAnalysesTotal: count });
    await render(<AdminCenterCard />);
    await click(button("Stats"));
    const card = [...container.querySelector('[data-admin-mobile-stats-rail]')!.children].find((node) => node.firstElementChild?.textContent === "Photo analysis");
    expect(card?.lastElementChild?.textContent).toBe(String(count));
    expect(container.textContent).not.toContain("Data unavailable");
  });
  it.each(["USER", "HELPER", "ADMIN", "OWNER"] as UserRole[])("keeps personal actions but never fetches backups in %s profile presentation", async (role) => {
    fixture.auth.user.role = role;
    await render(<AccountDataCard />);
    expect(getRemoteAccountBackups).not.toHaveBeenCalled();
    expect(document.querySelector("[data-account-mobile-runtime-rail]")).toBeNull();
    for (const label of [accountCopy.uk.exportAction, accountCopy.uk.revokeAction, accountCopy.uk.deleteAction]) expect(button(label)).toBeTruthy();
  });
  it.each(["USER", "VERIFIED_USER", "HELPER", "NUTRITIONIST", "MODERATOR", "ADMIN", "OWNER", "SUPER_ADMIN"] as UserRole[])("preserves %s diagnostics access without granting system-management permissions", async (role) => {
    fixture.auth.user.role = role;
    await render(<AdminCenterCard />);
    if (!canAccessAdminCenter(role)) {
      expect(getPlatformAccessOverview).not.toHaveBeenCalled(); expect(document.querySelector("h1")).toBeNull(); return;
    }
    expect(document.querySelectorAll("h1")).toHaveLength(1);
    expect(document.querySelector('[role="tablist"]')?.getAttribute("aria-label")).toBe("Admin Center");
    expect(container.textContent).not.toContain(QA_MODEL_ID); expect(getRemoteAccountBackups).not.toHaveBeenCalled();
    const tabs = Array.from(document.querySelectorAll('[role="tab"]'));
    expect(tabs.some((tab) => tab.textContent === "Система" || tab.textContent === "Користувачі")).toBe(false);
    const diagnostics = tabs.find((tab) => tab.textContent === "Діагностика"); expect(diagnostics).toBeTruthy();
    await click(diagnostics!); await act(async () => vi.dynamicImportSettled());
    expect(container.textContent).toContain(QA_MODEL_ID);
    expect(getRemoteAccountBackups).toHaveBeenCalledWith(fixture.auth.user.id, expect.any(AbortSignal));
    expect(getAdminPlatformStats).not.toHaveBeenCalled(); expect(listAdminUsers).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain(accountCopy.uk.deleteAction);
    expect(container.textContent).toContain(accountCopy.uk.operationsSubtitle);
    expect(container.textContent).not.toContain(accountCopy.uk.subtitle);
  });
  it("refuses direct operational panels for a USER", async () => {
    await render(<><AccountDataCard operational /><AssistantOperationsPanel /></>);
    expect(container.textContent).toBe("");
    expect(getRemoteAccountBackups).not.toHaveBeenCalled(); expect(getAssistantRuntimeStatus).not.toHaveBeenCalled();
  });
  it("does not claim export success until the existing account API confirms it", async () => {
    let confirm!: (value: Awaited<ReturnType<typeof exportRemoteAccountData>>) => void;
    vi.mocked(exportRemoteAccountData).mockReturnValueOnce(new Promise((resolve) => { confirm = resolve; }));
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:qa-export"); URL.revokeObjectURL = vi.fn();
    await render(<AccountDataCard />); await click(button(accountCopy.uk.exportAction));
    expect(exportRemoteAccountData).toHaveBeenCalledWith(fixture.auth.user.id, expect.any(AbortSignal));
    expect(download).not.toHaveBeenCalled(); expect(container.textContent).not.toContain(accountCopy.uk.exportSuccess);
    await act(async () => confirm({ exportedAt: QA_SYNC_TIMESTAMP, mode: "remote-cloud", snapshot: null, backups: [],
      user: { ...fixture.auth.user, age: 30, weight: 70, height: 175, gender: "male", goal: "maintain", activity: "moderate" } }));
    expect(download).toHaveBeenCalledOnce(); expect(container.textContent).toContain(accountCopy.uk.exportSuccess);
  });
  it("keeps backup download scoped to the same account in the relocated panel", async () => {
    fixture.auth.user.role = "HELPER";
    vi.mocked(getRemoteAccountBackups).mockResolvedValueOnce([{ id: "qa-backup", name: "backup.json", reason: "qa", updatedAt: QA_SYNC_TIMESTAMP, sizeBytes: 123 }]);
    vi.mocked(getRemoteAccountBackup).mockResolvedValueOnce({ id: "qa-backup", name: "backup.json", reason: "qa",
      updatedAt: QA_SYNC_TIMESTAMP, sizeBytes: 123, userId: fixture.auth.user.id, payload: {} });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    URL.createObjectURL = vi.fn(() => "blob:qa-backup"); URL.revokeObjectURL = vi.fn();
    await render(<AccountDataCard operational />); await click(button(accountCopy.uk.backupDownload));
    expect(getRemoteAccountBackup).toHaveBeenCalledWith("qa-backup", fixture.auth.user.id, expect.any(AbortSignal));
  });
  it("hides writer identifiers in personal settings, even for an admin, but preserves conflict recovery", async () => {
    fixture.auth.user.role = "ADMIN"; fixture.auth.syncStatus = "error"; fixture.auth.syncError = "changed on another device";
    await render(<CloudSyncStatusCard />);
    expect(container.textContent).not.toContain("987654");
    await click(button("Повторити синхронізацію")); expect(retryCloudSync).toHaveBeenCalledOnce();
    await click(button("Використати версію з хмари")); expect(pullLatestCloudSnapshot).toHaveBeenCalledWith({ discardQueuedChanges: true });
    await render(<CloudSyncStatusCard diagnostics />); expect(container.textContent).toContain("987654");
  });
  it.each([null, "invalid-time"])("does not show a green saved status without a confirmed timestamp (%s)", async (timestamp) => {
    fixture.auth.lastSyncedAt = timestamp;
    await render(<><SyncStatusChip /><CloudSyncStatusCard /></>);
    expect(document.querySelector(".MuiChip-colorSuccess")).toBeNull();
    expect(container.textContent).toContain("Ще не збережено");
  });
  it("keeps queued changes visibly unconfirmed even after an earlier successful save", async () => {
    fixture.auth.syncOutbox.pendingChanges = 2;
    await render(<><SyncStatusChip /><CloudSyncStatusCard /></>);
    expect(document.querySelector(".MuiChip-colorSuccess")).toBeNull();
    expect(container.textContent).toContain("2 змін очікують підтвердження");
  });
});
