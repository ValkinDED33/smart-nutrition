import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import VerifyEmailPage from "./VerifyEmailPage";

vi.mock("react-redux", () => ({ useDispatch: () => vi.fn() }));
vi.mock("../shared/language", () => ({ useLanguage: () => ({ appLanguage: "en", t: (key: string) => key }) }));
vi.mock("../features/profile/useProfileCloudAction", () => ({ useProfileCloudAction: () => ({ runProfileStateSave: vi.fn() }) }));

describe("confirmation email recovery", () => {
  it("shows a resend form without requiring an expired or missing token", () => {
    const html = renderToString(
      <MemoryRouter initialEntries={[{ pathname: "/verify-email", state: { email: "registration@example.test" } }]}>
        <VerifyEmailPage />
      </MemoryRouter>
    );
    expect(html).toContain("auth.confirmationRecoveryTitle");
    expect(html).toContain('type="email"');
    expect(html).toContain('value="registration@example.test"');
    expect(html).toContain('type="submit"');
    expect(html).toContain("auth.resend");
    expect(html).toContain('href="/login"');
    expect(html).not.toContain("auth.verifySuccess");
  });
});
