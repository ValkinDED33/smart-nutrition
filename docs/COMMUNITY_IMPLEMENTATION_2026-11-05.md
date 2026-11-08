# Community V1: implementation ledger

Started: 2026-10-31 after owner approval `+++`.
Last checked: 2026-11-07. **Local implementation; not release-certified.**
No staging, commits, push, deployment, production DB writes or Telegram sends.

## Ownership And Contract

One existing `/community` screen, existing Node API/authentication and configured
database. Public identities, unique canonical user pairs, requests, messages,
read cursors, blocks, reports and private immutable archives are server-owned.
They are not copied into the personal app snapshot or general sync outbox.

- Public discovery is explicit opt-in. DTOs expose only chosen public name,
  handle and stable userId, never email/health/profile/Telegram fields.
- Only the recipient accepts/declines; the sender cancels. Crossed requests
  stay pending, not silently accepted. All writes recheck canonical users.
- Accepted/unblocked pairs can send. Server owns sender, ID, time and sequence.
  Unique pair+sender+clientMessageId makes retries idempotent; changed content
  under a used key is a conflict, not a second message.
- Message history is member-only and cursor-paginated; read cursors are monotonic.
  Disconnect/block stops new messages but preserves the private history.
- Deletion removes public profile/archive/reporter reports, closes pairs and
  redacts that user's sent text; the peer's own messages remain.
- Reports acknowledge durable storage, not a claim of completed review.
  They now appear in the existing role-protected admin inbox. A moderator's
  decision is a separate, audited, backend-confirmed operation.

Endpoints under `/api/community`: capabilities, profile GET/PATCH, people,
connections/conversations, requests and accept/decline/cancel, disconnect,
messages GET/POST, read, blocks POST/DELETE, reports and archive.
Existing gateway protects auth/CSRF; service authorizes membership and transitions.
Authenticated-user rate buckets: discovery 30/min, requests 10/min, reports 5/min,
other writes 60/min; ordinary reads remain under the general API limiter.
Bodies are limited to 16 KiB, message text to 2000 characters.

## Storage

- SQLite: real synchronous BEGIN IMMEDIATE transaction; no await inside the
  shared DatabaseSync transaction. Messages are separate rows, not a growing
  personal JSON conversation. Archive pinned once; deletion trigger redacts text.
- PostgreSQL: tracked migration `202610310001`, frozen `COMMUNITY_SQL_SCHEMA_V1`,
  canonical user locks in sorted order, pair/message/report writes in one
  client transaction, rollback/release on failure. No second migration registry.
- MongoDB: explicit indexes, majority transactions, sorted canonical-user writes
  to conflict with concurrent ban/delete, shared session for pair/message/report
  and account-deletion cleanup. No unsafe transactionless write fallback.
  Atlas/replica-set transaction support is required for shared writes,
  moderation and canonical community deletion.

**Activation:** `SMART_NUTRITION_COMMUNITY_V2_ENABLED=false` by default; no real
environment was changed. Shared storage schema/indexes and protected moderation
initialize regardless of the discovery flag. Since the 2026-11-07 safety
package, the legacy archive is pinned privately on upgrade even when discovery
is disabled. Setting the flag false is not a claim of zero schema changes.

## Existing UI Migration

The old hub was replaced, not kept as another social application. It now has
Chats, People, Requests; explicit profile editor, retryable pending sends,
server-backed unread/read state, block/disconnect/report controls and a private
archive. No global chat, feed, forum, typing/online presence or attachments.

On desktop the list and selected chat are adjacent. On mobile the selected chat
is a full-screen dialog with Back, visualViewport sizing and safe-area handling.
The floating AI worker is unmounted on `/community` to avoid covering the private
composer; the normal assistant navigation remains. Since 2026-11-06, Learning
is a separate lazy tab; Chats remain the default instead of a tall module stack.

React Query scopes data by authenticated user, cancels reads on unmount, pauses
background interval refetches and backs off failed polling. API requests have a
20-second bound. A send retry preserves the pending clientMessageId; success is
shown only after server persistence. UI text is localized in uk/pl/en and does
not expose raw backend exceptions.

Legacy community is read-only in the new UI. Old per-user community listeners
and retryCloudSync writes were removed. Recipe templates no longer pretend to
be public community publications. Existing recipe/meal persistence is preserved.

## Related Root-Cause Fixes

- Auxiliary APIs used a stored base URL that rejected local same-origin proxy
  URLs, while login used that proxy successfully. The canonical base resolver
  now also returns configured/dev proxy fallbacks. Regression test added.
- Community now uses the canonical authenticated request transport as well.
  An expired access cookie is refreshed and the original request retried once;
  isolated tests cover that recovery, cancellation and bounded requests.
- SQLite full snapshot save returned undefined despite committing. It now
  returns the confirmed normalized snapshot, verified through stateService.
- Shared readJsonBody previously destroyed the socket before a 413/415 could
  flush. Oversized/wrong-type input now stops buffering, rejects once, and the
  error handler closes the connection after its safe response. Real HTTP 413
  and unit regressions cover this shared behavior.

## Evidence

Actual temporary SQLite/service/HTTP tests use three isolated synthetic users:
opt-in, unique handles, recipient consent, crossed/repeated requests, A/B
persistence after reopening storage, foreign-account denial, pagination, read
cursors, idempotency, block, disconnect, stale auth with canonical ban/delete,
reports, rollback, pinned legacy archive and snapshot separation.
The HTTP test uses real cookie auth and tests anonymous/CSRF/foreign-user denial,
send/read, deleted-session refusal and bounded request body rejection.

Mongo/PG adapter tests verify transaction/session/lock/index/migration contracts
with doubles. **They are not native database integration tests.** Local docker,
mongod and postgres executables were not available; production DB was not used
as a substitute.

Browser smoke used a separate temporary SQLite, no production env/providers:

1. A logged in through the normal login UI and saved an opted-in public profile.
2. B used a separate authenticated real HTTP session to request A.
3. A saw and accepted that incoming request in the UI.
4. A sent a message from the visible composer. B retrieved it through the API,
   persisted a reply, and the reply appeared in A's UI through polling.
5. B confirmed A's read cursor reached sequence 2.
6. A's session and both messages restored after a browser reload/reopened tab.
7. 320x568, 390x844 and 1440x900 had no document horizontal overflow; composer
   bottom stayed inside the mobile viewport, desktop rendered one conversation.
8. Desktop smoke found the floating assistant covering the composer; fixed by
   route policy and protected by a test. Real keyboard/device testing is pending.

QA files/screenshots in `logs/` are ignored, synthetic and local only. The native
HTTP second participant is not being described as a second independent browser.

## Open Release Gates

1. Native Mongo replica-set and PostgreSQL acceptance, concurrency, restart,
   deletion and migration/rollback on isolated databases.
2. Two independent browsers/devices, unread after relogin, timeout/retry/overlap,
   blocked/deleted peer changes during an open composer; real mobile keyboard
   and Telegram WebView layout. No live QA account mutations performed here.
3. Native/browser acceptance of the implemented moderator inbox, evidence
   access and review-conflict recovery. The local implementation is described
   below; this is no longer a storage-only report acknowledgement.
4. Native database acceptance of the permanent legacy-write retirement below.
   Flag-off rollback was tested locally, not a downgrade to an older unsafe
   backend binary. Such a downgrade is not an approved release strategy.
5. Native/browser acceptance of the now-implemented archive categories/download,
   scoped account export/backup and empty new-account state. The local evidence
   is in DATA_SAFETY_IMPLEMENTATION_2026-11-07.md. No old data is auto-published
   or delivered; large-history chunked export and physical retention remain open.
6. Owner approval for activation/publication after the gates. Codex does not
   commit, push, deploy or silently enable the feature.

Passing local quality does not close these gates. Broader product issues,
including the separately reproduced assistant-memory data loss and its approved
local fix, are recorded in `PRODUCT_EXPERIENCE_AUDIT_2026-11-05.md` and
`ASSISTANT_MEMORY_IMPLEMENTATION_2026-11-05.md`.

## Continuation: Moderation And Legacy Retirement, 2026-11-06

### One Existing Inbox

- Existing `GET /api/admin/reports` now reads canonical community reports as
  well as legacy content reports. Community reports have bounded cursor
  pagination and status filtering; open reports are the default. Status indexes
  are installed by SQLite/Mongo initialization and tracked PG migration
  `202611060001`; previous frozen migrations are unchanged.
- Legacy reports are selected by their action in the database, not filtered
  out of the latest unrelated audit events. The existing legacy section is
  still limited to its most recent 200 reports; this package does not invent
  moderation decisions for retired posts or a public social feed.
- HELPER retains inbox access but receives no private message, complaint text
  or participant identity in community summary rows. Evidence/review requires
  the existing content-moderation permission (including NUTRITIONIST), checked
  against the canonical user inside the transaction, not a stale client role.
- A detail endpoint exposes only the single reported message or the reported
  public-profile fields. It does not accept arbitrary conversation browsing.
  Deleted messages produce unavailable evidence. Private complaint/review text
  stays in its canonical report, not general audit logs.
- `GET/PATCH /api/admin/reports/community/:reportId` use no-store. Evidence
  access is audited before the response. Review validates an open expected
  status and a bounded note, saves reviewed/dismissed status and its audit in
  the same transaction. Concurrent or repeated decisions return conflict;
  users cannot adjudicate reports about their own messages or their own reports.
- The existing admin reports tab now has status selection, pagination,
  refresh, scoped evidence, review-note input, pending/error/retry/conflict
  states and confirmed receipts. Stats/audit refresh after confirmed review.
  Account/role-keyed remounts clear private UI state, outstanding requests abort,
  and expectedUserId is a refusal guard, never a way to select another account.
- The new client uses the existing authenticated transport: bounded requests,
  cookie refresh, abort and safe public errors. A malformed review receipt is
  not success. Repeat reporter submissions return the actual stored status.

### Permanent Read-Only Legacy Contract

The old personal community write API is retired in this version regardless of
the V2 flag, rather than maintaining another activation-state mechanism. New
UI no longer has a legacy writer. SQLite/PG/Mongo `upsertCommunityState` refuse
with 409; full snapshot restores preserve canonical old data instead of accepting
incoming community. PG conflict updates retain the existing community column;
Mongo snapshot writes omit it entirely. A disabled V2 flag therefore cannot
re-enable fake delivery, and no global marker can be erased by snapshot restore.

Canonical moderation remains available when discovery/messaging is disabled.
Mongo canonical user deletion and community redaction also stay transactional
when that flag is off. Existing private archives and new shared entities remain
separate and are not sent, republished or erased by the flag transition.

New backend defaults and frontend fallback state contain no demo friends,
messages, public posts, likes, score or progress. Existing archive records are
preserved, including historical demo records, rather than guessed at and deleted.
The later archive/export implementation and remaining native/browser acceptance
are recorded in DATA_SAFETY_IMPLEMENTATION_2026-11-07.md.

### Local Evidence And Limits

Real temporary SQLite service and cookie-authenticated HTTP tests cover the
report-to-inbox-to-evidence-to-decision chain, CSRF/access/account refusal,
canonical role/ban changes, competing decisions, audit rollback, restart,
status filtering/pagination, deleted evidence, accurate open counts, unrelated
audit noise, new-account emptiness and flag-on/off/on history preservation.

Mongo/PG tests verify transaction/lock/index/audit contracts with doubles, not
native DB durability. HTTP client tests cover auth refresh, abort, account guard,
safe errors and refusal of unconfirmed receipts. The updated static Mongo
contract verifies six remaining version-guarded snapshot writers and explicitly
requires the retired community writer to throw without a save call.

New moderator UI browser/device acceptance remains unperformed because browser
navigation approval is unavailable in this session; no alternate automation
was used. No real provider calls, external delivery, production DB writes,
commits or deployment were performed for this continuation.

The ordinary isolated `server/index.mjs` preview also passed an HTTP smoke with
the authorized test login and two temporary synthetic participants: report in
the existing inbox, denied ordinary-user evidence access, no-store, confirmed
review, repeated-decision conflict and persisted note on refetch. Temporary
participants were removed and the synthetic moderator role restored. The
previous workspace QA SQLite raised a startup I/O error and was left untouched;
this smoke used a fresh temporary database, not recovered or production data.

Final local gate: `npm run quality` exit 0, no lint warnings, 218 test files /
1397 tests, all audits passed, 170 contract checks, zero production dependency
vulnerabilities and no cycles. Bundle audit accepted the existing lazy 3D chunk;
initial payload 1101.00 KiB. Upstream Zod/Rollup annotation warnings remain.
`npm run server:check` exit 0 with zero mandatory failures and the existing
Brevo marketing-list warning. `git diff --check` passed. Package/lock files,
real env and read-only `.codex` were not changed. This is not release certification.
