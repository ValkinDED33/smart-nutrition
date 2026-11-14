# Registration Verification: 2026-11-14

## Scope and Result

Registration, confirmation recovery, login, cookie restore, and transactional mail
were checked. All code changes are local. No commit, push, deployment, production
database maintenance, password change, or role change was performed.

The owner withdrew the admin-login report after confirming access. The authorized
production QA account logged in successfully with its existing USER role; that
diagnostic session was logged out. This was an API check, not a browser smoke.

## Confirmed Defects Fixed Locally

- `src/shared/api/authRemote.ts`: register/resend/password-reset previously used
  an 18-second request timeout. Brevo's existing three 8-second attempts and retry
  backoff can exceed that before the Resend reserve is reached. These mail-bound
  auth calls now allow 60 seconds; ordinary auth requests are unchanged.
- `server/services/emailService.mjs`: Resend now uses the existing per-attempt
  abort mechanism too. Both providers together have a 50.4-second network/retry
  budget. Resend retries share one idempotency key. The installed SDK is covered
  by a regression test, not only a mocked email client.
- `src/pages/LoginPage.tsx` and `VerifyEmailPage.tsx`: unverified login and an
  invalid/expired confirmation link now offer the canonical resend endpoint.
  No confirmation bypass, automatic resend, parallel auth runtime, or password
  transmission in URLs was added. Recovery copy is localized for UK/PL/EN.
- `src/pages/RegisterPage.tsx`: concurrent email/name conflicts return to the
  affected step, rather than leaving an invisible field error on the password
  step. Registration and login trim email whitespace, never passwords.
- `server/storage/sqlite.mjs`: explicit numeric/string zero no longer falls back
  to true. Previously SQLite could read `email_verified = 0` as verified and allow
  an unconfirmed login. The production health endpoint currently reports MongoDB;
  this SQLite defect is not evidence of a production MongoDB confirmation bypass.
- `server/lib/domain.mjs`: same-user tokens issued in one second now have distinct
  standard JWT `jti` values. Previously equal refresh tokens conflicted with the
  session unique key on immediate re-login. Existing token verification remains
  backward-compatible; no existing sessions were revoked.
- `server/services/authService.mjs`: public auth responses take the language from
  the canonical saved profile when available, preserving registration language
  even on storage adapters without a user-level language field.

## Real Mail Evidence

- Existing local Brevo credentials returned HTTP 401 for read-only sender/log
  diagnostics because this workstation's IP is not authorized. Brevo security
  settings were not changed. This does not establish Render's IP authorization.
- Existing local Resend credentials report the sending domain as verified.
- The owner authorized one diagnostic email to a supplied address. The canonical
  mail service used Resend fallback, Resend returned `delivered`, and the owner
  confirmed receipt. No new account or real confirmation/reset token was created.
- This proves local-key provider failover and actual receipt. It does not prove
  that Render has identical keys or that its registration requests are succeeding.
  The original production non-delivery cause still needs a failing request ID
  matched to Render `[email]` logs and provider events if it recurs.

## Verification

- `npm test`: 234 files, 1634 tests passed.
- `npm run lint`: exit 0; existing pilot navigation/tab warnings remain.
- `npm run build`: passed.
- `git diff --check`: passed.
- New `server/routes/registration.integration.test.mjs`: actual HTTP controllers,
  auth/state repositories, fresh temporary SQLite, captured mail only. Covers
  availability, pre-verification denial, resend invalidation, confirmation, cookie
  restore, same-second re-login, duplicate signup, failed-delivery rollback,
  invalid input, expired links, and failed-resend recovery.
- New `src/pages/VerifyEmailPage.test.tsx`: server-rendered recovery screen without
  a token, including prefilled email and login return. No browser automation.

Ignored evidence is under `logs/registration-*-2026-11-14.log`.

## Remaining Release Boundaries

The earlier quality run failed the old safe-area contract. A subsequent pre-push
pass corrected the shell's real responsive cascade, removed duplicate page spacers,
and updated the contract without dropping its protection. See the later
[release checkpoint](RELEASE_CHECK_2026-11-14.md) for current gate results; the test
counts above remain the registration checkpoint, not the later total.

The owner deferred visual acceptance until after push. Browser/mobile acceptance
and post-deployment registration with real delivery remain required before claiming
the whole product is production-accepted.
