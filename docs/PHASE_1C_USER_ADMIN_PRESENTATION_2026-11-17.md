# Phase 1C: User / Admin Presentation

Implementation and local verification: 2026-11-16 to 2026-11-17.
Scope: approved Phase 1C in `MASTER_BLUEPRINT_AUDIT_2026-11-16.md`.

## Result

Phase 1C is complete locally. This is not an approval to deploy or a claim that the entire product is production-ready. No commit, push or deployment was performed. Existing unrelated work was preserved.

- `/admin` is the only composition point for Admin Center. The page has one h1 and no outer decorative card.
- Personal profile settings no longer embed Admin Center, including for ADMIN and OWNER.
- A lazy Diagnostics tab reuses account/sync panels and the extracted AI operations presentation. It does not create a second AI runtime, router, API client or persistence path.
- Personal account export, session revocation and account deletion remain in profile settings for all roles. The diagnostic presentation does not duplicate destructive personal actions.
- AI provider names, model IDs and priorities are absent from personal assistant settings, including for staff. Personal readiness and limited-mode feedback remain.
- User support lists and threads do not present raw ticket IDs. Admin support still presents the actual server ID; API identifiers, account scoping, message delivery and pagination are unchanged.
- Registration mail-delivery correlation remains available inside a closed native diagnostic disclosure, not in the primary error text. This is a presentation change, not an email/auth fix.
- Saved status is not green when no valid confirmed timestamp exists or changes are still queued. Save errors and retry/conflict recovery remain visible and use the existing Redux actions.

## Permissions And Contracts

| Context | USER / VERIFIED_USER | Existing staff roles |
| --- | --- | --- |
| Personal export/revoke/delete | Preserved | Preserved |
| Personal backup/runtime diagnostics | Not mounted or fetched | Not mounted or fetched |
| `/admin` | Existing access-denied screen | Existing `canAccessAdminCenter` gate |
| Diagnostics | No access | Same readonly operational role gate as before |
| Support moderation | No access | Existing ADMIN / OWNER / SUPER_ADMIN gate |
| System/users/moderation rights | Unchanged | Existing server permission flags, unchanged |

Behavioral tests cover USER, VERIFIED_USER, HELPER, NUTRITIONIST, MODERATOR, ADMIN, OWNER and SUPER_ADMIN. Diagnostics do not grant system-management or user-management permissions. Backup requests/downloads retain the current account ID and abort signal. User/role/context changes reset the panel's local request state. No real account roles, names or production records were changed.

## Files In This Package

- `src/features/platform/AdminCenterCard.tsx`: canonical composition, lazy diagnostics, h1, named tab group, minimum mobile tab height.
- `src/features/platform/AssistantOperationsPanel.tsx`: extracted existing provider presentation with loading, unavailable, not-configured and retry states.
- `src/features/platform/AdminPresentation.test.tsx`: role, presentation, deferred export, backup scope, conflict recovery and honest saved-state behavior.
- `src/pages/ProfilePage.tsx`: remove embedded admin module; preserve personal sync/account actions.
- `src/features/profile/AccountDataCard.tsx`: explicit operational presentation; no diagnostic fetches in personal settings.
- `src/features/profile/accountDataCardCopy.ts`: localized diagnostic title and description in UK/PL/EN.
- `src/features/profile/CloudSyncStatusCard.tsx`: personal/diagnostic presentation and confirmed-save feedback.
- `src/features/profile/AccountDataCard.contract.test.ts`: placement/account-context contract.
- `src/features/profile/featureWarehouseContract.test.ts`: AI operations ownership contract.
- `src/pages/AiCompanionPage.tsx`: remove provider presentation from personal settings; preserve readiness logic and API interfaces.
- `src/features/support/SupportTicketList.tsx`: ticket ID only in admin presentation.
- `src/features/support/SupportTicketThread.tsx`: same boundary for thread presentation.
- `src/features/support/support.interaction.test.tsx`: real ID preserved for admin, absent for user.
- `src/pages/RegisterPage.tsx`: closed diagnostic correlation disclosure with 44px summary target.
- `src/pages/RegisterPage.contract.test.ts`: correlation is preserved, disclosure is closed by default.
- `src/pages/onboardingProfileFlow.contract.test.ts`: personal settings retain account/sync controls without embedded Admin Center.
- `src/widgets/SyncStatusChip.tsx`: honest localized save status without false default success.
- `server/scripts/audit-smart-nutrition-contracts.mjs`: update placement/copy guards while retaining server sanitization checks. No backend runtime change.
- This report.

## Local Browser Evidence

Used the existing isolated preview at `http://127.0.0.1:5229` with its separate SQLite QA data. External AI, email, Telegram and food-provider requests were disabled. No production database or real user account was used.

Browser evidence: `logs/phase1c-browser-evidence.json`. There are 44 final viewport/context observations plus nine preliminary diagnostic observations. Measured widths: 320, 360, 390, 600, 768, 1024, 1199, 1200 and 1440. UK light covers admin diagnostics, admin profile and assistant settings; UK dark and PL light/dark cover diagnostics at 390/768/1440. USER profile and assistant settings were also checked at 320/390/768/1440.

- No document-level horizontal overflow was measured. Scrollable tab/diagnostic rails intentionally contain offscreen items; these are not classified as document overflow.
- Admin tabs measure 44px high on mobile/tablet and 48px from the existing MUI md breakpoint. Existing MUI keyboard behavior remains: End focuses Diagnostics, Enter selects it, and the focused tab scrolls into view.
- USER direct navigation to `/admin` displayed the access-denied screen without an admin/AI operations panel.
- ADMIN personal profile had no admin center or runtime rail and retained all three own-account actions. Keyboard focus reached session revocation without executing it.
- USER export completed through the actual account API, produced a browser download and only then showed success. Only synthetic local account data was exported.
- Support was verified end-to-end: USER created a local ticket; ADMIN received it with the actual server ID and replied; USER received the reply after logout/relogin. The user thread contained no UUID. This also exercised session restoration.
- In the deliberately AI-disabled QA runtime, diagnostics correctly displayed not configured. Provider/model rendering is covered by mocked contract/behavior tests; live AI generation was not exercised here.

Screenshots, native viewport captures, inspected visually:

- `logs/phase1c-support-reply-user-390.jpg`: received admin reply, no UUID.
- `logs/phase1c-admin-personal-account-390.jpg`: personal account actions, no embedded admin.
- `logs/phase1c-admin-keyboard-diagnostics-390.jpg`: focused diagnostic tab and mobile operations state.
- `logs/phase1c-admin-diagnostics-1440.jpg`: desktop light.
- `logs/phase1c-admin-diagnostics-dark-1440.jpg`: desktop dark.
- `logs/phase1c-admin-diagnostics-pl-dark-768.jpg`: Polish tablet dark.

Account deletion, revocation of all sessions and destructive conflict resolution were not executed in the browser. Existing automated backend/client tests remain green. Registration diagnostic disclosure was contract-tested; no new account was registered or external email sent in this package.

## Automated Checks

| Command | Result |
| --- | --- |
| `npm test` | PASS: 247 files, 1763 tests |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS, including TypeScript |
| `npm run audit:bundle` | PASS: 159 JS chunks, 3 initial assets, 1115.88 KiB initial payload |
| `npm run audit:contracts` | PASS: 177 checks |
| `npm run audit:architecture` | PASS: 782 modules, 2890 dependencies |
| `npm run audit:cycles` | PASS: no circular dependencies |
| `npm run audit:dead` | PASS |
| `npm run audit:deps` | PASS |
| `npm run audit:security` | PASS: 0 reported production vulnerabilities |
| `npm run audit:seo` | PASS: 19 checks |
| `git diff --check` | PASS |

Raw outputs are in `logs/phase1c-*.log`. Initial assets remain three; payload is +0.27 KiB against Phase 1B's 1115.61 KiB. No new eager vendor import or dependency was added. The existing large lazy Three.js chunk remains accepted by bundle audit; this package did not optimize or eagerly load it. Lighthouse/FCP/LCP were not rerun, so no performance score improvement is claimed.

## Deliberately Not Changed / Remaining Work

- F1 onboarding draft/continuity and F2 supplement safety remain separate P1 packages requiring explicit approval before implementation, as recorded in the approved blueprint.
- Profile security still contains the old long supplement module. Browser inspection also exposed clipped/oversized controls within that existing module on narrow widths. Absence of document overflow does not make those controls acceptable; this remains page-level follow-up, not a closed Phase 1C finding.
- Existing generic AI readiness/assistant copy and other long page sections were not rewritten. This package does not certify AI recommendation safety or successful live-provider execution.
- No DB/schema, storage adapters, AI keys/models/prompts/provider order/retries, food/scanner/photo, reward authority, reminder/Telegram delivery or partner-sharing semantics were changed.
- No auth/cookie/2FA/deletion semantics, CSP, CORS, HSTS, production environment variables or real owner identity changes.
- No real Android/iOS/Safari/WebView keyboard, camera, native Mongo/PostgreSQL, external Telegram delivery or PWA update/recovery acceptance in this package. A complete production release still needs those checks and closure of the remaining P1 issues.
- `.codex` knowledge files were read for contract alignment but are read-only in this environment. This report records the milestone without asserting a production deployment or rewriting accepted decisions.

Stop point: Phase 1C completed locally. Do not silently start the separate functional P1s or subsequent page redesign phases.
