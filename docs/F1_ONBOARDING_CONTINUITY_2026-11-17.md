# F1: Onboarding Continuity

Date: 2026-11-17. Approved scope: `F1_ONBOARDING_CONTINUITY_PLAN_2026-11-17.md`.

Implemented and verified locally. No commit, push, deployment or production account/data/environment changes. Existing Phase 1 and F2 work remains in the dirty worktree. This is an F1 acceptance report, not an all-product release verdict.

## Delivered Behavior

- Unfinished answers are stored as a bounded, owner-validated `onboardingDraft` inside the existing canonical cloud profile. No new database table, endpoint, service, global store or durable browser-storage key.
- The draft contains only edited answers, its owner, a valid questionnaire step and a server-stamped update time. Invalid legacy fields are discarded without fabricating answers. Existing profiles remain compatible.
- Existing cloud profile save/conflict/retry machinery handles persistence. A small form-local queue serializes requests and merges newer changes. Conflict recovery replays edited fields on fresh cloud state, preserving other answers and unrelated female/family context.
- Saving, Saved, invalid-input and failure/retry states are localized in UK/PL/EN. Saved means the latest valid edit was acknowledged, not merely typed. Incomplete numeric input is not replaced by a falsely saved default. Unsaved/invalid edits trigger the browser's existing before-unload warning mechanism.
- F5 and fresh login restore acknowledged answers. The existing choice entry offers a resume action; ordinary Continue does not finalize onboarding.
- Expected account identity, cache-owner epoch, abort signal and post-response assertions guard requests, cache writes, conflict recovery and local state replacement. Logout/account changes clear the old unowned temporary draft, not a confirmed cloud draft belonging to its owner.
- Private draft answers remain separate from finalized assistant personalization, user measurements, targets, women-health state and partner sharing. The canonical assistant profile loader explicitly removes the draft from its read view; memory/context views consume finalized data. No model, prompt, provider or Telegram delivery changes.
- Explicit Finish and Later retain their existing semantics. Completion drains pending edits and clears the draft in the confirmed profile write. Failed completion retains the draft. Scoped combined completion refuses a non-atomic persistence fallback. A stale draft cannot revive completed onboarding through the new save flow.

No offline durability is promised. Closing before server acknowledgement can still lose the pending edit; the UI must not call it Saved. Personal answers are not put into localStorage/sessionStorage/IndexedDB to hide that limitation.

## Root Causes Fixed

1. The original authenticated draft used an unowned runtime-memory key, so a full reload lost unfinished answers. It now uses the canonical profile field.
2. SQLite decomposes profile data instead of storing every root field automatically. The new field is preserved in existing `context_json`; changing only the root normalizer would have silently lost it.
3. SQLite had no atomic combined user/profile capability. The existing storage adapter now provides it in one `BEGIN IMMEDIATE` transaction, including version validation, metadata and snapshot replacement. Failure rolls back both user and profile. Profile versions advance monotonically for rapid writes.
4. The application shell keyed the entire routed subtree by each pathname. Moving between questionnaire steps unmounted the draft owner and aborted its requests. Only the onboarding route family now keeps a stable shell key; leaving it still releases the owner. Other route keys retain their behavior.
5. An initial route bookkeeping write could be aborted by StrictMode's effect replay. Mount restoration now performs no unnecessary write; actual route transitions enqueue their step alongside pending/confirmed answers.
6. Later attempted to assign to a frozen Redux reducer result before sending a request, leaving both actions disabled. Its completion payload is now constructed immutably. A missing save receipt is not treated as success.

Browser verification found the last two interaction defects after isolated save tests had passed. Rendered regressions now cover them; string-based source contract audits alone were not sufficient evidence.

## Files In This Package

These are F1 changes, not a claim that all existing edits in each file belong to F1.

### Contract And Persistence

- New `contracts/onboardingDraft.mjs` and `contracts/onboardingDraft.d.mts`: shared pure normalization and TypeScript declarations, without a server-to-frontend runtime import.
- `src/domain/profile/types.ts`, `src/features/profile/model/store.ts`: optional draft type/default/normalization, separate from completed personalization.
- `server/lib/domain.mjs`: initial profile default.
- `server/storage/sqlite.mjs`: canonical context storage, atomic combined save, transaction-bound version checks and monotonic versions.
- `server/storage/mongo.mjs`, `server/storage/postgres.mjs`: owner-checked field normalization; existing transactional write paths retained.
- `server/services/stateService.mjs`: validation at profile/snapshot/combined boundaries and stale-completion protection.
- `server/controllers/state.controller.mjs`, `server/services/authService.mjs`: optional expected-owner check and atomic scoped completion requirement.
- `server/services/ai/assistantProfileContext.mjs`: exclude the private draft from the canonical assistant read view.

### Client Integration

- `src/shared/lib/remoteStateCache.ts`, `src/shared/api/authRemote.ts`, `src/shared/api/auth.ts`: owner epoch, optional scoped requests/responses, existing session and public call compatibility.
- `src/features/auth/cloudConflictRecovery.ts`, `src/features/profile/profileCloudSync.ts`, `src/features/profile/useProfileCloudAction.ts`: scoped recovery/dispatch, exact intent rebase and synchronous in-flight protection using existing machinery.
- New `src/features/onboarding/model/useOnboardingDraft.ts`: form-local serialized intent queue, acknowledgement state, retry, invalid-input tracking, completion draining and lifecycle cancellation.
- `src/pages/OnboardingPage.tsx`: owner-keyed restoration, partial answer overlay and localized status/retry presentation.
- `src/pages/onboarding/types.ts`, `OnboardingChoicePage.tsx`, `OnboardingFinishPage.tsx`: compatible optional draft controls, resume and confirmed draft clearing.
- `src/pages/onboarding/OnboardingAgePage.tsx`, `OnboardingHeightPage.tsx`, `OnboardingWeightPage.tsx`, `OnboardingNamePage.tsx`: valid-input reporting and accessible input labels.
- `src/app/layouts/AppLayout.tsx`: stable key only within the questionnaire route family.

### Verification

- New `src/features/onboarding/model/useOnboardingDraft.test.tsx`, `server/services/onboardingDraft.test.mjs`, `src/pages/onboarding/OnboardingChoicePage.test.tsx`.
- Extended `src/shared/api/authRemote.test.ts`, `server/controllers/state.controller.test.mjs`, `server/services/authService.test.mjs`, `src/app/layouts/AppLayout.interaction.test.tsx`.
- Updated source contracts in `src/features/profile/useProfileCloudAction.test.ts`, `src/pages/onboarding/OnboardingFlow.contract.test.ts`, `src/pages/onboardingProfileFlow.contract.test.ts` and `server/scripts/audit-smart-nutrition-contracts.mjs`.
- `server/scripts/test-native-storage.mjs`: prepared draft restore/owner/version/completion/resurrection checks using a separate synthetic user inside the existing guarded disposable-database harness.
- Approved plan status and this report.

## Automated Verification

| Check | Result |
| --- | --- |
| `npm test` | PASS: 1790 tests in 250 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS: TypeScript and production build |
| `npm run audit:bundle` | PASS: 158 JS chunks, 3 initial assets, 1120.83 KiB initial payload |
| `npm run audit:contracts` | PASS: 178 checks |
| `npm run audit:architecture` | PASS: no layer violations |
| `npm run audit:cycles` | PASS: no cycles |
| `npm run audit:dead` | PASS |
| `npm run audit:deps` | PASS |
| `npm run audit:security` | PASS: 0 reported production vulnerabilities |
| `npm run audit:seo` | PASS: 19 checks |
| `git diff --check` | PASS |
| Native Mongo/PostgreSQL | NOT EXECUTED: no dedicated disposable connections supplied |

Logs: `logs/f1-*.log`. Native acceptance without QA configuration refuses before connecting (`QA_PROVIDER_REQUIRED`, configuration stage), which is expected and is not a native-storage pass.

Real temporary SQLite tests cover close/reopen, independent connection version conflicts, atomic completion, rollback after a forced database failure, owner rejection and privacy. Client tests cover one in-flight request, latest-acknowledgement state, retry, invalid input, account switch/late reply, A-to-B-to-A owner epochs, conflict replay preserving another session's answers and completed-profile protection. A browser Storage spy confirms the form save does not write private answers to durable browser storage.

Compared with F2's recorded 1115.88 KiB initial payload, this package adds 4.95 KiB. Initial asset count and vendor loading boundaries remain unchanged. The existing accepted large lazy Three.js chunk remains lazy. No dependencies were added. Lighthouse/FCP/LCP were not remeasured; no new performance score is claimed.

## Browser Acceptance

Local URL: `http://127.0.0.1:5229`. Synthetic QA accounts and isolated local SQLite only; external AI, email and Telegram disabled. No production credentials or accounts used.

- Name and valid age restored after full reload, before completion. Invalid age shows not-saved text and disables Next.
- Immediate edit plus Continue preserves the single questionnaire owner and saves without an aborted transition write.
- Motivation/support selections and a private support note survived F5.
- Pregnancy week/day, a private female-health note and an eye-color field survived F5. A read-only check of QA SQLite verified the confirmed women-health mode/note and public account name stayed unchanged.
- Assistant name, selected appearance and Expert personality survived F5 and an account switch back to the owner.
- E-to-I and H-to-I-to-H account switches did not display the previous owner's answers. Returning to H offered its resume action and restored its assistant selection.
- Explicit Finish updated the expected public fields, set completion and cleared the canonical draft. Both F5 and logout/relogin stayed on Today.
- Explicit Later with a saved draft cleared it, kept the existing public name and stayed on Today after F5. This does not redefine Later as a resumable skip; its existing completion semantics are preserved.
- 54 layout measurements at 320/360/390/768/1024/1440 CSS px: all three languages in both themes for saved status, plus invalid warnings in each language in dark mode. No document horizontal overflow or out-of-viewport status/input bounds measured.
- Keyboard Tab moved from the name input to Back with a visible focus outline. Back and Continue measured 44 CSS px high on the 390px viewport.

Evidence: `logs/f1-browser-verification.json`, `logs/f1-final-restored-name-390.jpg`, `logs/f1-support-restored-390.jpg`, `logs/f1-invalid-en-dark-320.jpg`, `logs/f1-women-restored-desktop.jpg`. Native screenshots were inspected. Network failure/retry and late-response races were tested automatically, not by a browser network interception claim.

The QA helper was restarted on a fresh copy of its disposable SQLite files after an earlier local QA path produced a disk-I/O error. Previous files were preserved; no production database repair, deletion or migration was attempted. The final isolated helper uses `logs/f1-final-preview-data` and is intentionally left available at the local URL.

## Unchanged And Remaining Limits

No new product modules, schema migration, provider/model/prompt changes, reminder delivery changes, reward rules, partner permissions, CSP/CORS/HSTS changes, production env changes or bundle refactor. No sensitive browser-storage persistence was introduced. Completed Phase 1/F2 changes were not reverted.

Native MongoDB replica-set/PostgreSQL transactional execution remains unverified until separate disposable databases are available. The harness is prepared, not represented as executed. Production login, live Telegram/AI/email, native mobile/WebView and PWA recovery were outside this package.

Knowledge-layer update needed: the former unowned in-memory authenticated questionnaire is no longer the continuity contract. The canonical profile draft, scoped save flow and atomic completion are now the implemented contract. `.codex` is read-only in this environment, so this report records the change without rewriting project-memory/rules files.

Stop at approved F1. No commit, push or deployment.
