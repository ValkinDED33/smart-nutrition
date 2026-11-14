# Technical Support Module: 2026-11-14

## Executive Summary

Implemented the owner's end-to-end Support specification in the existing local
checkout. Profile now exposes a localized support form, own-ticket history and
persistent conversation. Admin Center has a separate role-scoped Support tab,
status counters, filters, search, diagnostics, replies and status changes.
Community reports/messages remain separate. No demo tickets are seeded by the
application. No commit, push, deployment or production database mutation occurred.

Review roles applied: chief/brain for canonical ownership; production fixer/auditor
for validation, authorization and persistence; mobile guardian and React checklist
for responsive existing-MUI UI, lazy loading, cancellation and accessibility;
release guardian for the full gate; knowledge curator for this dated evidence.
These are specialist checklists, not spawned agents.

## Architecture And Decisions

- Existing HttpOnly session authentication -> protected API router -> Support
  controller/service -> the current storage engine's `storage.support` repository.
  `server/index.mjs` only wires these dependencies and the existing rate limiter.
- Separate `support_tickets` and `support_messages` tables/collections. Messages
  are independent rows/documents, not a growing ticket JSON array or audit log.
  SQL uses explicit columns and foreign keys; Mongo uses required indexed fields.
- PostgreSQL receives additive startup migration `202611140001`; existing frozen
  migrations are unchanged. SQLite initializes the additive schema/trigger at
  startup. Mongo creates indexes inside existing guarded initialization.
- Ticket creation and message writes are transactional. Administrative reply and
  status change audit entries are committed with the corresponding mutation.
  Mongo requires snapshot/majority transactions; there is no unsafe transactionless
  fallback. PostgreSQL locks actor/ticket rows; SQLite keeps synchronous callbacks
  in `BEGIN IMMEDIATE`, without asynchronous SQLite transaction callbacks.
- Authenticated identity and fresh stored roles own writes. Optional
  `expectedUserId` is a stale-draft guard, never a client-selected identity.
  Foreign tickets return 404. Support administration is restricted to ADMIN,
  OWNER and legacy SUPER_ADMIN; content moderators/helpers/nutritionists are not
  silently granted access to private account/support data.
- Categories/statuses, lengths, query limits and cursors are validated. Messages
  are rendered as escaped text. SQL search is parameterized with literal wildcard
  escaping; Mongo regex input is escaped. SQLite's scoped `support_lower` function
  supports Ukrainian/Polish case folding without overriding other modules' LOWER.
- Diagnostics whitelist pathname, user agent, platform and screen dimensions.
  Query/hash fragments, cookies, localStorage and arbitrary fields are discarded;
  recognized credential-shaped diagnostics are rejected. Internal storage errors
  become recoverable `SUPPORT_UNAVAILABLE`, never raw exception responses.
- Existing in-memory/Redis limiter factory enforces 5 ticket creations/minute and
  30 reply/status/read writes/minute per authenticated user. No second limiter
  runtime, API transport, Redux store, WebSocket or polling loop was introduced.
- Optional client request IDs deduplicate retries with unique indexes; changed
  payload reuse is a conflict. Message sequence numbers provide durable unread
  watermarks even for replies with identical timestamps. Explicit read writes are
  monotonic; GET does not mark a ticket read. Administrator read state is shared
  by the support team, not tracked as a separate inbox for each administrator.
- User replies reopen `waiting_for_user` and `resolved` to `in_progress`. First
  support reply moves `new` to `in_progress`. Closed tickets reject both parties'
  messages until an administrator explicitly reopens them.
- Account deletion removes owned tickets/messages. Retained support replies to
  other users are anonymized; retry keys are cleared to avoid uniqueness conflicts
  when multiple deleted administrators used the same request ID. Account export
  includes support data through the existing export endpoint. Export is bounded
  and fails rather than returning silent partial data above 10,000 rows per set.
- Support UI uses UK/PL only. In the existing English app locale this module
  deliberately falls back to UK, rather than introducing unrequested English UI.
  Existing MUI/Lucide/theme patterns remain. Dialogs become full-screen on phones;
  histories are paginated, requests abort on unmount, write controls prevent double
  submission, failed drafts remain editable, and success replaces the initial form
  only after a validated backend response.

## Endpoints

All endpoints require the existing authenticated session and CSRF policy.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/support/tickets` | Create ticket and first message; 201 |
| GET | `/api/support/tickets` | Only the current user's tickets |
| GET | `/api/support/tickets/:ticketId` | Own ticket and paginated thread |
| POST | `/api/support/tickets/:ticketId/messages` | User reply |
| POST | `/api/support/tickets/:ticketId/read` | Acknowledge observed sequence |
| GET | `/api/admin/support/tickets` | Admin list, filters/search and counters |
| GET | `/api/admin/support/tickets/:ticketId` | Admin thread and diagnostics |
| POST | `/api/admin/support/tickets/:ticketId/messages` | Support reply and audit |
| PATCH | `/api/admin/support/tickets/:ticketId/status` | Status change and audit |
| POST | `/api/admin/support/tickets/:ticketId/read` | Team read watermark |

Ticket lists default to 20, maximum 50, with updatedAt/id cursors. Profile initially
requests 3 tickets. Threads default to the latest 50 messages, maximum 100 per page,
with `beforeSequence` paging. List filters: status/category/search/limit/cursor.
Admin counters represent all tickets by status, independent of selected filters.
Existing `GET /api/account/export` additionally includes the own Support dataset.

Audit actions: `support.ticket_replied` and `support.ticket_status_changed`.
Their details contain only ticketId/previousStatus/nextStatus, not message text.

## Files In This Package

This inventory covers Support only. Earlier uncommitted AI/auth/navigation pilot
work remains intact and is not attributed to this module.

New backend source and tests:

- `server/lib/support.mjs`
- `server/routes/support.routes.mjs`
- `server/routes/support.integration.test.mjs`
- `server/services/supportService.mjs`
- `server/services/supportService.test.mjs`
- `server/storage/supportSql.mjs`
- `server/storage/supportSqlite.mjs`
- `server/storage/supportPostgres.mjs`
- `server/storage/supportMongo.mjs`
- `server/storage/supportAdapters.test.mjs`

New frontend source and tests:

- `src/shared/types/support.ts`
- `src/shared/api/support.ts`
- `src/shared/api/support.test.ts`
- `src/features/support/SupportCard.tsx`
- `src/features/support/SupportDialog.tsx`
- `src/features/support/SupportTicketList.tsx`
- `src/features/support/SupportTicketThread.tsx`
- `src/features/support/AdminSupportPanel.tsx`
- `src/features/support/supportCopy.ts`
- `src/features/support/supportCopy.test.ts`
- `src/features/support/support.interaction.test.tsx`

Existing files extended:

- `server/index.mjs`
- `server/routes/index.mjs`
- `server/runtime/errorHandler.mjs`
- `server/runtime/rateLimits.mjs`
- `server/runtime/rateLimits.test.mjs`
- `server/services/authService.mjs`
- `server/services/authService.test.mjs`
- `server/scripts/test-native-storage.mjs`
- `server/storage/sqlite.mjs`
- `server/storage/postgres.mjs`
- `server/storage/mongo.mjs`
- `src/domain/user/roles.ts`
- `src/pages/ProfilePage.tsx`
- `src/features/platform/AdminCenterCard.tsx`
- `src/shared/api/authProvider.ts`
- `package.json`
- `package-lock.json`
- `SMART_NUTRITION_MASTER_IMPLEMENTATION_PLAN.md`
- `docs/RELEASE_CHECK_2026-11-14.md`
- This report, `docs/SUPPORT_MODULE_2026-11-14.md` (new).

Only a dev dependency, pinned `jsdom@27.4.0`, was added for real React interaction
tests in memory. No runtime dependency was added. Vitest environment guidance:
[Vitest environments](https://vitest.dev/guide/environment.html) and
[jsdom](https://github.com/jsdom/jsdom). No browser process or automation channel
was used as a substitute for the unavailable browser permission.

## Verification

Full `npm run release:gate`: PASS, exit 0.

- Lint: no errors or warnings.
- TypeScript and production build: passed.
- Full test suite: 242 files / 1697 tests passed.
- Bundle, SEO (19 checks), production dependencies, security, cycles, dead-code,
  architecture and contracts (177 checks): passed. Production dependency security
  audit: 0 vulnerabilities. Existing lazy Three.js vendor chunk remains within
  the accepted bundle policy; Support is lazy-loaded from Profile/Admin Center.
- Production configuration: 0 failed required checks. Existing optional Brevo
  marketing-list warning remains; it does not disable transactional email.
- Full dev dependency audit still reports 21 findings (13 moderate / 8 high).
  Comparing affected package paths and versions with HEAD showed no newly added
  or changed vulnerable nodes from jsdom. No unrelated dependency repair was run.
- `git diff --check`: passed.
- Pending diff and all 32 untracked files were checked against local credential
  values without printing them: no matches. `.env`, logs and `.codex` remain
  ignored; no staged changes or commit were created.

Added coverage:

- Actual temporary SQLite: ownership, validation, role revocation, replies/status,
  durable read marks, retry dedup/conflicts, transaction rollback on audit failure,
  paging/search including Ukrainian/Polish, reopen after storage restart, account
  deletion and colliding deleted-author retry keys.
- Real HTTP auth/router/controllers with isolated SQLite: anonymous 401, normal
  user admin 403, foreign 404, CSRF, write limits and complete user/admin/relogin
  flow. Existing account export endpoint includes only the current user's tickets.
- Mongo/PostgreSQL driver contracts: indexes, transaction sessions/row locks,
  parameterized queries, rollback, migration, deletion and repeatable export.
- Auth export rejects unavailable/oversized Support datasets, not partial success.
- Frontend API adapter: existing requestRemote/auth path, endpoint methods,
  response validation, safe errors and cancellation.
- In-memory React interaction tests: UK/PL entry, form opening/validation/submit,
  confirmed success, failed draft preservation, own ticket/thread, read/reply,
  actual separate Admin Center Support tab, admin reply/status and escaped HTML.

Independent local runtime smoke also passed through the Vite same-origin proxy
and real `server/index.mjs`: cookie login, create, admin list/reply, foreign access
denial, unread/read, user continuation, resolved state after relogin, full account
export and closed-ticket rejection. The diagnostic sessions were logged out.
Only synthetic data in a separate SQLite was used. Email, Telegram, external AI
and external food catalogs were disabled. `/profile` and `/admin` served HTML;
this is route delivery evidence, not rendered browser acceptance.

Ignored local evidence:

- `logs/support-release-gate-2026-11-14.log`
- `logs/support-final-focused-2026-11-14.log`
- `logs/support-unicode-deletion-2026-11-14.log`
- `logs/support-local-smoke-2026-11-14.log`
- `logs/support-adapters-ui-2026-11-14.log`
- `logs/support-dev-audit-2026-11-14.json`

## Release Boundaries And Next Stage

Local implementation and automated gate passed. This does not certify deployed
Support or claim a completed whole-product/mobile audit.

1. No dedicated native PostgreSQL or Mongo replica-set QA instance was available.
   The existing guarded `npm run test:storage:native` script now includes Support
   concurrent replies, restart/read persistence and deletion checks, but was not
   run against production or misreported as native acceptance.
2. Real browser/mobile visual, keyboard, safe-area and screen-reader acceptance
   remains unverified. In-memory UI tests and HTML delivery are not screenshots
   or real-device evidence. Existing browser restrictions were not bypassed.
3. Publication remains owner-controlled. Deploy matching backend/frontend revisions,
   allow existing startup migrations/indexes to finish, then check a user/admin
   conversation in the deployed environment. No new Support env variables or keys
   are required. Keep `.env`, logs and `.codex` ignored.
4. Binary uploads/screenshots, object storage integration, email/Telegram/push
   notifications, Notification Platform events and real-time transport are
   deliberately deferred. The first version refreshes on entry/actions/manual
   refresh. No base64 attachment storage or per-second polling was added.
5. Current scalar read/request fields extend the requested model additively.
   Existing auth/admin/platform contracts are not replaced. Do not repurpose
   Community or audit records as the Support message store in later stages.

Next highest-impact acceptance step: isolated native-storage run when QA instances
are provided, plus owner browser review at the local Profile/Admin entrypoints.

`.codex` knowledge files remain untouched because they are a read-only local
knowledge layer in this workspace. This tracked report/master checkpoint records
the new contract without rewriting historical ADRs or claiming production status.
