# Local Release Check: 2026-11-14

Scope: prepare the existing uncommitted AI/auth work and approved navigation,
Today, Food and chat pilots for owner publication. No commit, push or deployment
has been performed. This is not acceptance of every product module or device.

This checkpoint predates the separately requested technical Support module.
For the later package, current file inventory and 242-file / 1697-test gate, see
[Support implementation evidence](SUPPORT_MODULE_2026-11-14.md). The 1645-test
result below remains historical pilot evidence, not the latest full-suite total.

## Fixes In The Pre-Push Pass

- `AppLayout.tsx`: fixed a real responsive MUI cascade defect, not just the static
  audit. At 900-1535px `py.md` set bottom padding back to 32px while the fixed
  64px navigation remained visible. `pt` now controls only the top; safe-area
  bottom padding survives until the same `xl` breakpoint that hides the bar.
- `HomePage.tsx` and `MealBuilderPage.tsx`: removed redundant page padding/spacers
  on top of the shared shell's reservation. Home no longer adds another 96px plus
  safe area; Food no longer appends another 88px plus safe area.
- `audit-smart-nutrition-contracts.mjs`: the existing safe-area check now enforces
  the actual common breakpoint, 64px bar and one shared reservation. It also
  rejects the old duplicate page spacers. No audit or quality stage was disabled.
- `PageShell.tsx`: compact workspace actions stack below the heading on phones
  instead of competing for a single narrow row.
- `SectionTabs.tsx`: missing/unknown active sections keep one keyboard entry point;
  indexed access uses bounded array/NodeList methods. Existing keyboard navigation
  and the legacy non-workspace appearance are retained.
- Removed a permanently hidden duplicate logout button. The working desktop and
  More-sheet logout commands remain. Cleaned up warnings in the changed pilot code
  without disabling lint rules.
- Corrected the master plan's stale approval status. The first pilot was approved
  for implementation; remaining pages are not silently declared restyled/accepted.

## Evidence

- New `AppLayout.test.tsx` renders the real shell with actual MUI theme and language
  providers. It inspects emitted Emotion CSS, not copied sx constants. The test
  reproduced the 900px bottom-padding override before the fix and passes after it.
  It checks navigation/padding breakpoint agreement, localized five-item navigation
  in UK/PL/EN and light/dark themes, and clearance with safe-area insets 0-60px.
- New `PageShell.test.tsx` checks the emitted phone/desktop header directions and
  the unframed workspace. SectionTabs tests verify a single keyboard entry point
  and 44px workspace controls, including an invalid active section.
- Temporary SQLite preview, API through the same-origin Vite proxy: login,
  HttpOnly cookie session restore, saved profile/onboarding, meals, water and
  account-scoped assistant memory all passed. Diagnostic session was logged out.
  Routes for Today/Food/chat/confirmation returned HTML successfully; this is
  route delivery evidence, not rendered browser/device acceptance.
- Production databases were not used for these checks. Preview email, Telegram
  and external AI calls are disabled. No additional real email was sent.
- Actual diagnostic email receipt was separately confirmed by the owner during
  the [registration check](REGISTRATION_CHECK_2026-11-14.md).

Final `npm run release:gate`: PASS (exit 0).

- Lint: no errors or warnings.
- TypeScript and production build: passed.
- Tests: 236 files / 1645 tests passed.
- Contract audit: all 177 checks passed; SEO audit: all 19 checks passed.
- Bundle, production dependencies, security, cycles, dead code and architecture:
  passed. Production security audit reports 0 vulnerabilities; no dependency cycles
  or architecture violations. The pre-existing lazy Three.js chunk remains inside
  the accepted bundle-audit policy; no dependency was added in this package.
- Backend production configuration: 0 failed required checks. Optional Brevo
  marketing contact sync remains disabled without `SMART_NUTRITION_BREVO_LIST_ID`;
  this does not disable transactional registration mail. No fake list ID was set.
- `git diff --check`: passed; no merge conflicts or staged changes.
- Existing local credential values were compared against the pending diff and all
  10 untracked files: no matches. Values were not printed. `.env`, logs and `.codex`
  remain ignored; no secret file is tracked.

Local technical verdict: ready for owner push with the explicitly deferred visual
acceptance below. Earlier failing runs are superseded by the successful final run,
not silently omitted. Production acceptance still follows owner publication and
the agreed post-push checks.

Ignored local evidence:

- `logs/prepush-shell-focused-2026-11-14.log`
- `logs/prepush-types-2026-11-14.log`
- `logs/prepush-contracts-fixed-2026-11-14.log`
- `logs/prepush-preview-http-2026-11-14.log`
- `logs/release-ready-final-2026-11-14.log`

## Publication Boundaries

The owner explicitly deferred visual review until after push. Browser automation
remains unavailable and was not retried through another channel. No real phone,
camera, keyboard, Telegram WebView or PWA-install visual pass is claimed. Native
Mongo replica-set/PostgreSQL QA instances are still unavailable; real temporary
SQLite and native-storage contract tests are not substitutes for those instances.

The local preview remains at `http://127.0.0.1:5209`, with an isolated database and
external delivery disabled. It must not be mistaken for the production deployment.
After owner publication, check matching frontend/backend revisions, CORS/cookies,
PWA update recovery, actual registration and email verification, then inspect the
three pilots on phones before propagating their style across remaining screens.

Existing AI limitations remain in the separate activation ledger: Google primary
generation did not pass its last live capacity check; technical fallbacks did.
No model/provider order or owner keys were silently changed in this pre-push pass.

When publishing, include new runtime source files as well as modified tracked files,
especially `server/lib/aiProviderRegistry.mjs` and the new regression tests. Keep
`.env`, logs and `.codex` ignored. The owner's required commit message is exactly
`smart-nutrition`; this check does not create that commit or push the branch.
