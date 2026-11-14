import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const readSource = (relativePath: string) =>
  readFileSync(resolve(process.cwd(), relativePath), "utf8");

describe("auth token URL contracts", () => {
  it("keeps reset-password token in runtime state before cleaning the URL", () => {
    const source = readSource("src/pages/ResetPasswordPage.tsx");

    expect(source).toContain(
      'const [token] = useState(() => searchParams.get("token")?.trim() ?? "");'
    );
    expect(source).toContain('clearSensitiveSearchParamsFromCurrentUrl(["token"]);');
    expect(source).toContain("await resetPassword(token, data.password);");
  });

  it("keeps verify-email token in runtime state before cleaning the URL", () => {
    const source = readSource("src/pages/VerifyEmailPage.tsx");

    expect(source).toContain(
      'const [token] = useState(() => searchParams.get("token")?.trim() ?? "");'
    );
    expect(source).toContain('clearSensitiveSearchParamsFromCurrentUrl(["token"]);');
    expect(source).toContain("verifyRegistration({ token })");
  });

  it("provides canonical resend recovery after unverified login or an expired link", () => {
    const login = readSource("src/pages/LoginPage.tsx");
    const verify = readSource("src/pages/VerifyEmailPage.tsx");
    expect(login).toContain('to="/verify-email"');
    expect(login).toContain("state={{ email: unverifiedEmail }}");
    expect(verify).toContain("await resendRegistrationVerification({");
    expect(verify).toContain("email: recoveryEmail.trim().toLowerCase()");
    expect(verify).toContain('to="/login"');
    expect(verify).not.toContain('searchParams.get("email")');
  });
});
