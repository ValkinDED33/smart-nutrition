# Assistant Memory And Canonical Context

Date: 2026-11-05. Status: implemented locally, not deployed or release-certified.

## Approved Scope

The owner explicitly approved moving the existing assistant memory to the
configured database, safely importing its old data, loading saved onboarding
for web/Telegram, and testing concurrent writes, recovery and forgetting.
No new product module, dependency, commit, push, deployment or production
database operation was authorized or performed for this package.

Selected specialists: chief/brain for canonical ownership, production fixer
for persistence and API contracts, AI architect for shared context and truthful
receipts, release guardian for verification, knowledge curator for this ledger.
The project knowledge files in `.codex` are read-only; accepted contract changes
and current risks are recorded here rather than silently modifying that layer.

## Root Causes

The original repository replaced one shared `assistant-memory.json` after an
asynchronous read. A temporary reproduction acknowledged two writes but retained
only one user. A separate probe showed onboarding disappearing at AI context
normalization. The memory tab displayed a frontend profile projection instead
of the learned record actually read by the backend.

Another reproduced race affected forgetting: an AI request could start before
the forget boundary, finish later, and be persisted with its completion time.
Its old facts would then re-enter the model through apparently newer history.

## Canonical Ownership

- The existing `assistantMemoryRepository` now requires the configured storage
  capability. It has no JSON or browser persistence fallback.
- SQLite uses an `assistant_memory` table, canonical-user foreign key with
  deletion cascade, and `BEGIN IMMEDIATE` around fresh read/change/write.
  Its connection has a bounded five-second busy timeout rather than immediately
  rejecting a competing writer. A two-worker test reproduced the rejection
  before that fix and confirms all twelve writes afterward.
- PostgreSQL registers frozen migration `202611050001` and locks the canonical
  user with `FOR UPDATE` before the same mutation contract.
- Mongo uses a unique userId index and majority transaction, touching the
  canonical user in the same session to serialize competing writes/deletion.
  Unsupported transactions fail closed, not through transactionless upserts.
- SQL/Mongo revisions are server-owned. Explicit edits and forgetting require
  the currently observed revision; stale devices receive a safe 409.
- Agent learning mutates fresh state inside the transaction. A disabled record
  refuses automatic updates without incrementing its memory revision.
- Identity is stable authenticated userId, never display name or body userId.

## Legacy Import And Retention

Startup reads the existing `dataDir/assistant-memory.json` only as an import
source. It imports a valid row only when that canonical user still exists and
has no database memory record. Existing corrections and disabled tombstones
win over the old file on every subsequent startup.

The source is not overwritten or deleted. Migration diagnostics include only
counts and safe codes, not facts, names or raw exceptions. Corrupt/unreadable
legacy input or failed import sets `needsReview`. The application can still
start, but an unknown memory row is unavailable rather than invented empty
or silently written over unreviewed legacy data. Existing canonical rows remain
usable. This degraded state requires operator review, not a success message.

Preserving the source is a migration safeguard, not complete historical-data
erasure. Active-memory forgetting clears facts and writes a durable disabled
tombstone; the old source and historical backups still require an explicit
retention/retirement policy after verified import. Do not blindly roll back
to a file-based release after users edit/forget canonical memory: that old
release cannot enforce the new tombstones.

## Profile, Learned Facts And History

The backend loads the saved profile rather than trusting stale browser
onboarding or client-supplied memory. One bounded projection supplies saved
name, goal, goal notes/selections, primary/all frictions, support styles and
support note to web AI, direct agent actions and Telegram AI. Existing profile
tone/role and appropriate family/women-health context remain canonical too.
Web and the direct Telegram agent share a safe loader: unavailable profile
context becomes a safe error, not a successful action, default replacement or
private database exception in a reply/receipt/log.

Learned facts remain separate from profile answers. Ordinary model requests
read them without re-saving derived context. Current profile settings outrank
stale saved personality/old enum goals. Favorite foods are preserved rather
than discarded during repository normalization.

The selected friction changes actual follow-up destinations: emotional/social
support, next-meal support for schedule/evening friction, or coach focus for low
energy. Saved gentle/energetic style changes confirmed agent replies; direct
style keeps the compact receipt. Primary saved choices determine the first
follow-up; all bounded selections remain in provider context. This is not a
claim that daily recommendation/report strategy has been fully personalized.

Successful editing or forgetting records a history cutoff. Older chat messages
remain separately visible in chat history but are excluded from future model
input. Pending turns are timestamped at request start, so completion after a
later cutoff cannot reactivate their old contents. An already-running provider
request cannot be recalled; its response may still finish. Newly supplied
questions and retained profile answers are not erased by forgetting facts.

Free-text "remember this" has no new action tool in this package. The prompt
must not claim durable saving without a write receipt; explicit memory editing
and confirmed existing agent learning are the supported write paths. No live
provider behavior or paid model call was used as a substitute for tests.

## API And Existing Screen

- `GET/PATCH/DELETE /api/assistant/memory` use the existing protected API router,
  session cookies and CSRF boundary. No independent auth system was added.
  Memory responses include `Cache-Control: private, no-store`.
- PATCH accepts only bounded fact fields and enabled state, requires revision,
  and returns the committed record. Body userId cannot change ownership.
- DELETE clears all learned arrays/mood and disables learning. It does not
  silently delete the saved profile or visible chat history.
- The existing `/coach?section=memory` tab now reads the actual server record.
  Profile answers have their own section/link; learned facts have edit,
  refresh, enable/disable, and confirmed-forget controls.
- Loading, unavailable data, conflict, save failure and confirmed results are
  separate states. Facts are not presented as saved optimistically. Queries
  are user-scoped with zero inactive retention; reads support cancellation.
- The shared authenticated transport handles cookie refresh and request bounds;
  no memory-specific refresh subsystem was introduced.
- Account export includes the owner's canonical memory. Account deletion removes
  its SQL memory through cascade or Mongo cleanup; orphan writes are refused.

## Verification

Targeted local tests passed after implementation:

- Actual temporary SQLite: two users and twelve same-user mutations retain all
  results; two simultaneous independent worker connections retain all twelve
  confirmed writes; legacy import/re-import; stale
  edit refusal; rollback/reopen/rename; disabled learning; deletion/orphan refusal.
- Restoring an old full snapshot with duplicated profile memory leaves the
  canonical disabled tombstone unchanged and does not expose those old goals
  as canonical profile/learned memory.
- Actual HTTP plus SQLite: cookie auth, anonymous denial, foreign-origin CSRF,
  forged body ownership, stale revision 409, bounded body 413, forgetting,
  reread, and rejection after account deletion.
- Canonical service: profile stays separate after forget; own account export
  contains facts but no password hash; invalid edits have safe failures.
- Shared context: saved profile beats stale browser answers; arrays are bounded;
  three agent personas produce different confirmed reply/follow-up behavior;
  saved onboarding reaches the Telegram conversation path. An unavailable
  profile stops the action without exposing private exception text.
- Provider doubles: old history and forged client memory do not revive facts;
  a pending pre-forgetting response finishing after the cutoff is also excluded.
- Frontend API contracts: canonical responses required; stale success rejected;
  nonempty/enabled forget response cannot produce confirmed forget success.
- PostgreSQL/Mongo doubles: locks, transactions, sessions, revisions, rollback,
  no orphan writes, and no transactionless fallback. Not native integration.

Final `npm run quality`: **PASS**, exit 0 on the completed source changes:

- ESLint and TypeScript/Vite production build passed.
- All **213 test files / 1343 tests** passed.
- Bundle audit passed: 153 JavaScript chunks, 3 initial assets, 1103.72 KiB
  initial payload. The existing 714.46 KiB lazy Three vendor remains explicitly
  accepted by the bundle policy; this is not a mobile performance certification.
- SEO discovery passed all 19 checks; production dependency audit passed.
- npm security audit reported 0 vulnerabilities. A previous attempt failed on
  registry DNS; retry and the final complete pipeline succeeded.
- Cycle audit found none; dead-code audit passed; architecture audit passed
  across 716 modules / 2465 dependencies; all 168 contract checks passed.
- `git diff --check` passed. No source, lockfile or history was staged/committed.

Rollup still emits its upstream Zod annotation warnings; the build succeeds.
The earlier TypeScript error in a new mock assertion was fixed before this
final run. These are local automated results, not production certification.

`npm run server:check` passed with zero failed required checks. This reads
configuration, not a database connection or live email/Telegram delivery.
The existing non-blocking warning is a missing Brevo marketing-list id.

The isolated development preview was restarted with the completed backend and
Vite UI at `http://127.0.0.1:5199/coach?section=memory` (backend 4399).
Only synthetic fixtures in ignored QA SQLite are used; provider credentials,
Telegram and external food lookups are disabled. This is not the production
QA account or evidence of a successful browser inspection.

## Open Gates And Product Work

Update 2026-11-06: memory reads and mutations from the UI now bind the expected
account as well as the revision. A stale action from account A using account B's
session is refused before mutation; mismatched read receipts are not cached
under A. Actual HTTP/SQLite and client tests cover that boundary. This does
not replace the pending visual account-switch/refresh acceptance below.

The connected daily-context/recommendation/report/learning/hint work has since
been implemented locally; its current evidence and remaining gates are in
`DAILY_JOURNEY_IMPLEMENTATION_2026-11-06.md`.

1. Run native PostgreSQL and Mongo replica-set acceptance on isolated databases:
   simultaneous processes/devices, deletion races, restart, legacy import and
   operator recovery/rollback. Those runtimes are unavailable locally; production
   was not touched as a substitute.
2. Visually accept the new memory panel at small mobile/desktop sizes, real
   keyboard, loading/failure/conflict and account switch, including an in-flight
   cookie refresh/mutation during account switching. A new browser navigation
   was not executed because the tool's approval/usage limit blocked it. No other
   browser/CDP/terminal automation was used to bypass that restriction.
3. Verify real web/Telegram sessions and provider fallback after publication on
   approved isolated accounts. Local Telegram tests send no real messages.
4. Verify source completeness and retire/retain legacy files and backups under
   an explicit policy. Database backup/export must include canonical memory;
   ordinary profile snapshots are not its recovery source.
5. The broader audit remains open: day-correct browser nudges, recommendation
   priorities, report-to-action paths, learning application, reward integration,
   safe adoption analytics and Community V1 release gates.

Decision: canonical ownership is implemented and locally testable; do not call
the entire product ready or publish the unverified database/UI behavior as
certified. The next highest-impact product work is the existing daily journey,
not a new module or another memory store.
