# Smart Nutrition: Local Release Handoff

Date: 2026-12-09, Europe/Warsaw.

## Executive Summary And Verdict

**Ready to commit/push this validated local batch for deployment verification, with the explicit caveats below. Not a claim that the entire product or live production has been accepted.**

The final `npm run release:gate` completed with exit code 0 after the last responsive profile-tab correction. No commit, staging, push or deployment was performed. Branch remains `master`; HEAD remains `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`.

The existing multi-package working tree was preserved. The final work closes profile composition F6, release lint scope and newly reported production dependency vulnerabilities. It does not open a new feature/refactor package.

Specialists: `smart-nutrition-chief` / `smart-nutrition-brain` for canonical ownership, `production-fixer` for scoped corrections, `mobile-guardian` for responsive checks, `release-guardian` for the canonical gate and `knowledge-curator` for truthful handoff/documentation boundaries.

## Completed Scope

Earlier accepted work is documented separately:

- [Landing accessibility, llms.txt and editable account name](LANDING_ACCESSIBILITY_AND_ACCOUNT_NAME_2026-11-15.md).
- [Shell/navigation](PHASE_1A_SHELL_NAVIGATION_2026-11-16.md), [shared controls](PHASE_1B_SHARED_CONTROLS_2026-11-16.md), [user/admin presentation](PHASE_1C_USER_ADMIN_PRESENTATION_2026-11-17.md).
- [F1 onboarding continuity](F1_ONBOARDING_CONTINUITY_2026-11-17.md), [F2 supplement safety](F2_SUPPLEMENT_SAFETY_2026-11-17.md), [F7 assistant studio](F7_ASSISTANT_STUDIO_2026-11-17.md).
- [Food feedback](F14_FOOD_ACTION_FEEDBACK_2026-11-17.md), [food navigation/admin stats](F10_F11_FOOD_NAVIGATION_AND_ADMIN_STATS_2026-11-17.md), [recipe localization](F8_RECIPE_LOCALIZATION_2026-11-17.md), [recipe nutrition](N1_RECIPE_NUTRITION_CONSISTENCY_2026-11-17.md).
- [Public copy/trust](F9_PUBLIC_COPY_AND_TRUST_2026-11-18.md).
- [Final F6 profile acceptance](F6_PROFILE_COMPACTNESS_2026-12-09.md): selected-only Telegram/Support tabs, retained canonical Progress/Meals links, grouped secondary settings, mutable account name, existing assistant personalization and 44px disclosures.

The frozen master audit remains a historical snapshot, not an automatically rewritten acceptance checklist. Individual reports distinguish their implemented scope from the remaining queue.

## Final Release Corrections

### Lint Scope

ESLint was traversing 525 TS/TSX files inside ignored local QA snapshots, including old repository copies. `eslint.config.js` now ignores `logs/**`, `.codex/**` and `.codex-remote-attachments/**`, alongside existing dist/coverage exclusions. Actual application, server, contracts and test paths remain in scope. `server/scripts/lintScope.test.mjs` verifies six inclusion/exclusion boundaries through the real ESLint API.

This changes lint's input ownership, not its rules or the canonical release commands.

### Production Dependency Security

The first release gate correctly failed fresh dependency advisories. Targeted updates replaced affected versions; no `audit fix --force`, major migration, new production dependency, override or audit waiver was introduced.

| Package | Manifest now | Lockfile installed version |
| --- | --- | --- |
| DOMPurify | `3.5.0` | `3.5.0` |
| i18next | `^26.3.4` | `26.7.2` |
| MongoDB driver | `^7.8.0` | `7.10.0` |
| react-router-dom | `7.18.5` | `7.18.5` |
| react-router | transitive | `7.18.5` |
| websocket-driver | transitive, existing parent range | `0.8.3` |

`package.json` and `package-lock.json` must travel together. Supported runtime in this verification: Node 24.15.0 / npm 11.12.1. Node 24 satisfies the updated driver's and router's declared engine requirements; keep deployment runtime supported rather than installing with ignored engine errors.

Relevant primary advisory records: [DOMPurify](https://github.com/advisories/GHSA-hrxw-jjj6-2g2j), [i18next](https://github.com/advisories/GHSA-6jcc-5g8w-32mx), [MongoDB SRV validation](https://github.com/advisories/GHSA-qmhq-mh7j-xr7c), [React Router](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f), [WebSocket driver](https://github.com/advisories/GHSA-pgmr-8h6h-x8vv).

`src/integration/runtime/content.browser.test.ts` exercises the existing real DOMPurify browser path: executable tags/handlers/JavaScript URLs are removed; safe formatting/internal links and caller configuration remain supported. It does not replace sanitization with a mock or change the public sanitizer interface.

### Responsive Selected Tabs

The final local browser run found that changing language or narrowing a desktop window could hide the selected profile tab outside the horizontal rail. `ProfileSectionTabs` now reveals that tab after label/selection changes and resize, with listener cleanup. It changes only horizontal rail position, not vertical position during a resize. Two interaction regressions and the central composition guard protect this behavior.

## Final Automated Checks

Command: `npm run release:gate`, after the final tab fix. Exit code: **0**.

| Included check | Result |
| --- | --- |
| `npm run lint` | PASS: 0 errors, 65 warnings; warnings are not suppressed or claimed resolved |
| `npm run build` | PASS: TypeScript + Vite |
| `npm run audit:bundle` | PASS: 158 JS chunks, 3 initial assets, 1128.89 KiB initial payload |
| `npm run audit:seo` | PASS: 19 checks |
| `npm test` | PASS: 1934 tests in 265 files |
| `npm run audit:deps` | PASS |
| `npm run audit:security` | PASS: 0 reported vulnerabilities with `--omit=dev` |
| `npm run audit:cycles` | PASS: no circular dependency found |
| `npm run audit:dead` | PASS |
| `npm run audit:architecture` | PASS: 804 modules / 3049 dependencies, no violations |
| `npm run audit:contracts` | PASS: 180 checks |
| `npm run server:check` | PASS: 0 failed required configuration checks |
| `git diff --check` | PASS |

Final evidence: `logs/release-2026-12-09-gate-final.log`. Earlier failing logs are retained rather than presented as successful checks. The final focused suite also passed before the complete gate.

Known warnings remain visible:

- Lint has 65 warnings. Broad warning cleanup is not hidden in this release finish.
- Rollup reports two annotation-position warnings from Zod dependency comments and removes those annotations. Build succeeds; no dependency source was patched to silence them.
- The bundle audit explicitly accepts the lazy 714.46 KiB Three.js vendor chunk under existing mobile/runtime guards. Initial asset count remains three. No eager scanner, photo, markdown, native-bridge or 3D import was added in the finishing work. No new Lighthouse/FCP/LCP score is claimed.
- Brevo has no `SMART_NUTRITION_BREVO_LIST_ID`; marketing contact sync is disabled. This warning is not a transactional email delivery failure. No list, key or env value was created to silence it.
- The security result covers production dependencies, not all development dependencies or a complete penetration test.

## Local Browser And Persistence Evidence

Local UI: `http://127.0.0.1:5229`, API 4429, isolated synthetic SQLite fixture. Production AI/mail/Telegram/catalog calls were disabled.

Final December evidence: `logs/release-2026-12-09-browser.json`.

- Fifteen profile observations at 320/390/1440px: Data, Security, Assistant, legacy Telegram hash and Support. No document horizontal overflow, unexpected full Telegram/Support modules or measured disclosure targets below 44px.
- Eight additional PL/EN x light/dark x 320/1440 observations passed after the selected-tab fix.
- Synthetic account name: normal UI save confirmed by backend, F5 restored the saved value, original name restored successfully.
- Native screenshot inspected: `logs/release-2026-12-09-profile-mobile.jpg`.
- Earlier November role/language/theme matrices, keyboard focus, relogin and canonical Progress/Meals links are detailed in the F6 report. They are historical evidence, not silently counted as fresh December tests of every page.

The old QA fixture failed to reopen with a Windows SQLite I/O error. Original files were retained; a separate copied QA fixture was used for the successful fresh run. No production recovery operation or DB migration was performed.

## Commit Boundary

- Include the complete coherent source batch, not only already tracked modified files. Several required application/contract/test files are currently untracked, notably `contracts/onboardingDraft.mjs`, `contracts/onboardingDraft.d.mts`, onboarding draft hooks, profile disclosures/account-name controls, recipe display helpers and admin assistant presentation. Omitting imported new files would break the clean checkout.
- Keep `package.json` and `package-lock.json` together. Existing approved removal of the supplement recommendation model/tests belongs to F2 and is intentional, not accidental cleanup.
- Do not force-add `.env`, `.codex`, QA helpers/databases, `logs`, screenshots, credentials or `dist`. Ignore boundaries were checked; no such private runtime files are currently tracked. Env templates remain the tracked examples.
- A heuristic scan of 154 changed/new text files found zero common provider-token/private-key pattern matches. It reports no secret values and is not a full external security scan.
- The eventual commit message required by the owner is exactly `smart-nutrition`.
- No changes have been staged by this finishing pass; no commit/push/deploy commands were executed.

## Deployment Verification Still Required

This batch contains frontend and backend changes, shared onboarding contracts and a backend driver update. Deploying only the frontend is not acceptance of the batch.

1. Commit/push the complete source batch; confirm the same commit is deployed on both backend and frontend and the supported Node runtime is used.
2. Verify backend health/readiness and production frontend/API routing, public CORS and cookies. Run `npm run audit:live` against the real public deployment.
3. Use the existing dedicated smoke account for authenticated checks (`npm run audit:live:auth` when configured). Do not use personal/admin credentials as routine test fixtures or print secrets.
4. Verify session restore, onboarding draft save/F5/relogin/final completion, account-name save, profile deep links, assistant personalization and studio confirmation. Include an eligible female/family account and the admin role without modifying production roles.
5. Verify real meal/product create and restore, scanner camera start/permission/cleanup, photo analysis, AI tool confirmation and actual Telegram connect/reminder delivery. Local contract tests are not proof of external delivery or hardware behavior.
6. On a real mobile device/WebView/PWA, verify keyboard/safe areas, bottom navigation, service-worker update and stale-chunk recovery; confirm users are not pinned to old assets/API hints.
7. Check registration/verification email delivery if its production env or provider state changed. `server:check` validates configuration, not mailbox arrival.

There are no separate native QA MongoDB replica-set/PostgreSQL connections available. Guarded native checks were prepared earlier but were not executed against the working database. Do not mark native adapter acceptance complete from mocked contracts or configuration validation.

## Deliberately Not Changed And Next Scope

No additional AI runtime, provider/model/key changes, second reminder/meal system, production account rename, new cloud table/service, CSP nonce/hash rollout, HSTS preload, CORS relaxation or aggressive bundle optimization was added in the finishing work.

Full women/family/coach page compactness remains separate follow-up work. This handoff closes the current validated batch, not every item in the historical whole-product audit. Highest-impact next step is deployment verification of this same batch before expanding product scope.

`.codex` is ignored/read-only and was not rewritten. Carry forward these verified local milestones into future knowledge maintenance without inventing production acceptance or rewriting frozen audit history.
