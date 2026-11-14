import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { SupportApiError } from "@shared/api/support";
import { supportCategories, supportStatuses } from "@shared/types/support";
import { canManageSupport } from "@domain/user/roles";
import { getSupportCopy, getSupportLanguage, supportError, validateSupportDraft } from "./supportCopy";

describe("Support form policy and localization", () => {
  it.each(["uk", "pl"] as const)("localizes all categories, states and validation for %s", (language) => {
    const copy = getSupportCopy(language);
    expect(Object.keys(copy.categories)).toEqual([...supportCategories]);
    expect(Object.keys(copy.statuses)).toEqual([...supportStatuses]);
    expect(Object.values(copy.categories).every((label) => label.length > 0)).toBe(true);
    const draft = { category: "bug" as const, subject: " x ", message: "1234567890" };
    expect(validateSupportDraft(draft, copy)).toEqual({ category: "", subject: "", message: "" });
    expect(validateSupportDraft({ ...draft, subject: " ", message: "short" }, copy)).toMatchObject({ subject: copy.subjectError, message: copy.messageError });
    expect(validateSupportDraft({ ...draft, subject: "x".repeat(121), message: "x".repeat(4001) }, copy)).toMatchObject({ subject: copy.subjectError, message: copy.messageError });
    expect(validateSupportDraft({ ...draft, subject: "x".repeat(120), message: "x".repeat(4000) }, copy)).toEqual({ category: "", subject: "", message: "" });
  });
  it("uses Ukrainian rather than leaking English labels for the non-PL locale", () => {
    expect(getSupportLanguage("en")).toBe("uk"); expect(getSupportCopy("en").title).toBe("Технічна підтримка");
  });
  it("maps private server failures to localized recoverable copy", () => {
    const copy = getSupportCopy("uk");
    expect(supportError(new SupportApiError("SUPPORT_CLOSED", 409), copy)).toBe(copy.closed);
    expect(supportError(new SupportApiError("SUPPORT_UNAVAILABLE", 503), copy)).toBe(copy.unavailable);
    expect(supportError(new SupportApiError("PRIVATE_EXCEPTION", 429), copy)).toBe(copy.limited);
    expect(supportError(new Error("private DB connection"), copy)).not.toContain("private DB");
  });
  it("keeps support private from general moderation roles and exposes it in Profile and Admin", () => {
    for (const role of ["USER", "VERIFIED_USER", "HELPER", "NUTRITIONIST", "MODERATOR"] as const) expect(canManageSupport(role)).toBe(false);
    for (const role of ["ADMIN", "OWNER", "SUPER_ADMIN"] as const) expect(canManageSupport(role)).toBe(true);
    const profile = readFileSync("src/pages/ProfilePage.tsx", "utf8");
    const admin = readFileSync("src/features/platform/AdminCenterCard.tsx", "utf8");
    expect(profile).toContain('<SupportCard key={user.id} ownerId={user.id}');
    expect(admin).toContain('activeTab === "support"');
    expect(admin).toContain("canManageSupport(access.role)");
    expect(admin).toContain("<AdminSupportPanel");
    expect(admin).toContain("<AdminReportsPanel");
  });
});
