import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");
const registerPagePath = "src/pages/RegisterPage.tsx";

describe("RegisterPage contract", () => {
  it("preserves the real delivery correlation id inside a closed support disclosure", () => {
    const source = readSource(registerPagePath);
    expect(source).toContain('component="details" data-registration-diagnostics="true"');
    expect(source).toContain('t("errorBoundary.diagnostic")');
    expect(source).toContain("request:{deliveryUnavailableRequestId}");
    expect(source).toContain("error.requestId ?? error.diagnostics?.requestId ?? null");
  });
  it("keeps password confirmation on the password step without early mismatch errors", () => {
    const source = readSource(registerPagePath);

    expect(source).toContain('type RegistrationStep =');
    expect(source).toContain('"password"');
    expect(source).toContain("confirmPasswordField");
    expect(source).not.toContain('| "confirm"');
    expect(source).not.toContain('case "confirm"');
    expect(source).not.toContain('registrationStep === "confirm"');
    expect(source).toContain("const shouldShowConfirmPasswordError");
    expect(source).toContain("Boolean(dirtyFields.confirmPassword)");
    expect(source).toContain("Boolean(touchedFields.confirmPassword)");
    expect(source).toContain("submitCount > 0");
    expect(source).toContain("error={shouldShowConfirmPasswordError}");
  });

  it("keeps the UI password policy aligned with the backend contract", () => {
    const registerSource = readSource(registerPagePath);
    const resetSource = readSource("src/pages/ResetPasswordPage.tsx");
    const domainSource = readSource("server/lib/domain.mjs");

    for (const source of [registerSource, resetSource]) {
      expect(source).toContain('.min(8, t("validation.passwordMin"))');
      expect(source).toContain('.max(10, t("validation.passwordMax"))');
      expect(source).toContain('.regex(/[A-Z]/, t("validation.passwordUpper"))');
      expect(source).toContain('.regex(/\\d/, t("validation.passwordDigit"))');
      expect(source).not.toContain('t("validation.passwordSymbol")');
      expect(source).not.toContain('t("validation.passwordLower")');
    }

    expect(domainSource).toContain("(?=.*[A-Z])(?=.*\\d).{8,10}");
    expect(domainSource).toContain("Password must be 8 to 10 characters");
  });

  it("returns to the affected field when final registration detects a concurrent duplicate", () => {
    const source = readSource(registerPagePath);
    expect(source).toMatch(/error\.code === "EMAIL_IN_USE"\) \{\s*setRegistrationStep\("email"\)/);
    expect(source).toMatch(/error\.code === "NAME_IN_USE"\) \{\s*setRegistrationStep\("name"\)/);
    expect(source).toContain('email: z.string().trim().email(');
  });
});
