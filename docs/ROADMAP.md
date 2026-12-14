# Smart Nutrition Execution Roadmap

Updated: 2026-12-14. Planning baseline: master `b75a66c`.

This consolidated plan incorporates the owner's full plan dated 2026-12-12.
It extends the earlier goals; it does not cancel unfinished work. Historical
audits are evidence to recheck against current code, not defects to fix twice.

## Product Goal

Build an advertising-ready AI-first wellness product with a living assistant,
clear daily navigation, reliable food logging, and a substantial character
collection. Users must understand what to do now, what benefit their saved data
provides, and why returning tomorrow is useful.

Existing capabilities must participate in the main user journey. Memory,
onboarding, recommendations, reports, learning, community, women-health, family,
and Telegram must not remain disconnected cards or code-only features.

## Evidence And Current Baseline

- The latest local verification of the delivered package passed 2276 tests in
  281 files, lint 0/0, production build, and the offline dependency, cycle,
  architecture, bundle, SEO, dead-code, and contract audits. Contracts: 180/180.
  These are recorded results, not a new verification run.
- The owner confirmed green CI for `b75a66c`. Preserve the existing quality gate;
  do not reopen CI setup or weaken checks as part of feature work.
- The delivered package includes guarded return refresh for chat, reminders,
  Home, and WaterTracker, owner-scoped reminder operations, and safer water retries.
- Food editor, scanner, and photo return continuity remains open. Protect drafts
  and camera lifecycle before enabling automatic snapshot refresh there.
- F1 onboarding continuity, F2 supplement safety, and F7 assistant studio already
  have delivered implementation work. Preserve it and validate specific gaps.
- The owner reports a generated pack of 53 characters. This does not prove that
  all assets, states, labels, entitlements, or product placements are integrated.
- Local checks and owner-confirmed CI do not certify live Telegram delivery,
  real-device WebView/PWA behavior, payments, or production readiness.
- Advertising remains NO-GO until the release conditions below are demonstrated.

## Non-Negotiable Contracts

- Backend/cloud is the source of truth. No parallel AI, reminder, food, family,
  payment entitlement, or character-ownership system.
- Confirmation, pending state, failure, and recovery must be truthful. AI cannot
  claim a saved action without the canonical backend receipt.
- Stable ownership uses userId, never an editable name or avatar label. Late
  responses and retries cannot cross accounts or overwrite newer records.
- Preserve unfinished onboarding, user-created reminders, food history,
  assistant memory, owned cosmetics, and integrations during migration.
- Character personality cannot change medical safety, encourage unsafe behavior,
  shame food/weight, or bypass support preferences. No diagnosis or prescriptions;
  nutrition and photo estimates remain editable and explicitly uncertain.
- Keep mobile navigation compact, controls accessible, both themes readable,
  and UK/PL/EN coherent across the whole product.
- Confirmed data-loss, auth, or privacy blockers take priority over cosmetics.

## Immediate Batch: Stage 1 Quick Wins

1. Verify and correct onboarding/profile labels for robot_luna, robot_orion,
   robot_nova, robot_iris, robot_cosmos, robot_crystal, robot_cyber, robot_flame,
   robot_hologram, shiba, and baby_dragon. Validate actual IDs before editing.
2. Show existing catalog description/tagLabel in shop previews with UK/PL/EN copy.
3. Trace N1: the finish-step `writePreAuthOnboardingDraft` call and actual storage
   policy. Remove only proven obsolete writes without breaking F1. A helper name
   alone does not prove health data reaches localStorage. One-time deletion of
   legacy browser data needs an explicit owner decision.
4. Synchronize `docs/QUALITY_GATE.md` with owner-confirmed CI at `b75a66c`, strict
   lint, and ES2025 server coverage. Do not invent a run result or redesign the gate.
5. Remove proven dead client-side purchase calculations, preserving reads,
   server-owned purchase validation, inventory, and owned appearances.
6. Resolve dog support: real catalog entry or deliberate contract retirement
   with legacy selection handling, never an orphaned kind.

Acceptance: no wrong fallback labels or dead purchase controls; lint 0/0, tests,
contracts, and existing CI pass. No personal data is silently deleted.

### Local Checkpoint: 2026-12-12

- Items 1-2: onboarding uses catalog titles/tags without a second incomplete kind
  dictionary. Profile/studio labels use the same catalog; focused shop previews
  display their existing translated description and tag.
- Item 3: removed the unreachable pre-auth write from the authenticated finish
  screen. The helper used memory-only storage, not localStorage. Canonical cloud
  draft preparation/retry and completion-failure recovery remain covered; existing
  browser cleanup policy was not changed and no new deletion was introduced.
- Item 4: quality documentation now records the tracked workflow, owner-confirmed
  CI, strict custom lint rules, and ES2025 server coverage. The audit checks the
  accepted workflow contract instead of requiring obsolete ignored-workflow copy.
- Item 5: removed unused client purchase/equip mutators and Redux actions. Read-only
  affordability/inventory views and canonical server-confirmed selection remain.
- Item 6: retain dog as a legacy-only appearance, not a new sale or a replacement
  with corgi. Tests prove migration/reread preserves it without charging or minting
  items, new selection cannot grant it, and previewing another look does not change
  the saved identity. The Stage 2 kind contract must represent this compatibility.
- Local checks passed: lint 0 warnings/0 errors, 2341 tests in 281 files, build,
  contracts 180/180, architecture, dependency, cycle, dead-code, SEO, and bundle
  audits. Build retains the two existing Zod annotation warnings. Initial bundle:
  1112.31 KiB, 3 initial assets, 160 JavaScript chunks.
- Browser visual acceptance remains pending: no connected browser was available.
  Temporary visual-fixture files were removed. No production API/DB, provider key,
  external security audit, production config certification, or live device test
  was used for this checkpoint. There is no new CI run before an authorized push.
- Implementation is local and uncommitted. Do not equate this checkpoint with a
  deployed release or advertising readiness; earlier continuity goals stay open.

## Required Continuity Workstream: Earlier Goals Remain Open

1. Food diary: preserve grams, meal type, product selection, and open drafts on
   return; protect save/edit/delete/repeat across concurrent writes, account
   changes, failed requests, and refresh/relogin restore.
2. Barcode/photo: verify camera stop/resume/cleanup, replaced-file and late
   recognition responses, editable estimates, partial failures, and confirmed
   intake without duplicates. Reuse existing canonical product/meal guards.
3. Women-health/partner sharing: verify saved context, visible entrypoints,
   permissions, onboarding continuity, and refresh/relogin restore. Keep lifecycle
   context in the canonical profile and scoped partner contracts.
4. Assistant value: trace saved goals, motivation, frictions, preferences, and
   support style into chat, recommendations, notifications, reports, and Telegram.
   Check memory recall, update, conflict handling, and forgetting.
5. Existing learning/community/analytics/extra modules: demonstrate a discoverable
   entrypoint, real data/action path, and useful result. Integrate existing
   capabilities before expanding the feature inventory.
6. Prove real web/Telegram continuity and phone/PWA/WebView behavior after deploy.
   Browser emulation and unit tests do not replace camera or delivery evidence.

This workstream is not canceled by characters or monetization. Keep coherent
local batches alongside Stages 1-2; safety blockers take priority.

### Continuity Checkpoint: Food Mutation Safety

- Removed the dangerous whole-diary fallback after failed entry deletion,
  template create/delete, and saved/recent product commands. A refusal now stays
  a refusal; it cannot overwrite newer records using the caller's old snapshot.
- All meal cloud mutations require backend-returned meal state before Redux
  confirmation. Whole-diary edit/template application no longer treats a local
  candidate as confirmation; the existing PUT endpoint now returns canonical meal
  state, just like granular endpoints. Frontend and backend must deploy together.
- The eight canonical meal HTTP mutations capture/pass the existing owner scope,
  bind expectedUserId in the query, and are checked by the server before body
  processing or mutation. Late responses cannot update the next account's cache
  or diary, and 401 refresh cannot replay an old command for a replacement owner.
- Meal feedback retains the original owner epoch for retries. Account switching
  or logout/relogin removes the ability to replay the old operation or display its
  late success/failure as the new account's result. Existing duplicate-action locks
  and stable photo/repeat entry IDs remain covered.
- Conflict recovery reuses the existing protected pullLatestCloudSnapshot action
  with preserveLocalChanges and required meal data, rather than clearing unrelated
  outbox changes. UI claims a loaded cloud version only when that read succeeded.
- Retired six unused fallback-state builders. Restore tests use canonical payload
  fixtures; positive/negative command tests verify exact server state and refusal
  without a second write. No food, template, or product feature was removed.
- Local checks passed on 2026-12-12: lint 0/0, 2635 tests in 284 files, build,
  contracts 180/180, architecture (838 modules, 3353 dependencies), dependency,
  cycle, dead-code, SEO, and bundle audits. Initial payload: 1112.16 KiB, 3 initial
  assets, 160 JS chunks. The two existing Zod annotation warnings remain.
- This does not close food return continuity. Same-owner response ordering and
  stale full-diary candidates are covered by the next checkpoint below. Open editor
  inputs, camera stop/resume, and photo/search preparation across account/view
  changes before the first mutation remain open. Automatic snapshot refresh is not
  enabled for the food editor, scanner, or photo draft in this batch.
- No production mutations, native Mongo/Postgres acceptance, browser/camera/PWA
  device smoke, live Telegram delivery, external security audit, or new CI run was
  performed. Changes remain local and uncommitted; no push or deploy occurred.

### Continuity Checkpoint: Meal Version And Stale-Candidate Guards

- The existing requestRemote transport captures X-State-Version before its first
  await, keeping it unchanged during backend discovery and same-owner 401 refresh.
  A stale command can no longer silently borrow the refreshed session's version.
  Whole-diary PUT refuses to run without a known cloud version.
- Meal responses are checked against both cached snapshot and metadata versions
  before either cache is written. Responses older than an accepted global or meal
  version, or missing a required version, use the existing STATE_CONFLICT recovery;
  no automatic mutation replay or second sync queue was added. This intentionally
  also rejects late receipts after a newer water/profile write rather than rolling
  their metadata backward. Accepted meal data and metadata are cached together.
- The meal cloud helper rechecks response versions before Redux/companion hydration.
  Whole-diary edit/template application also checks the caller's base against the
  current Redux slice and normalized cached meal before transport. Stale candidates
  cannot overwrite an accepted diary or claim success.
- Added 26 regression cases, including eight mutation routes through same-owner
  refresh and late replies, two concurrent replies arriving in reverse order,
  unversioned receipts, a cache-to-Redux handoff race, and stale edit/template bases.
- Local checks passed on 2026-12-12: lint 0/0, 2661 tests in 284 files, build,
  contracts 180/180, architecture (838 modules, 3353 dependencies), dependency,
  cycle, dead-code, SEO, and bundle audits. Initial payload: 1112.67 KiB with the
  same 3 initial assets and 160 JS chunks; the two Zod annotation warnings remain.
- At this checkpoint, server receipt consistency and original-entry validation
  remained open; the next checkpoint below addresses them. Client version checks
  are still not proof of serializable writes. Equal-timestamp writes and legacy
  sync-listener/outbox receipt handling need separate verification.
- No production calls, native Mongo/Postgres acceptance, browser/device smoke,
  external security audit, commit, push, deployment, or new CI run was performed.

### Continuity Checkpoint: Consistent Meal Receipts And Editor Drafts

- All eight meal mutation responses, including product intake, now use the same
  getMealStateReceipt service/repository path. Food and metadata are read together:
  SQLite uses a read savepoint, PostgreSQL reads one snapshot row in one SELECT,
  and MongoDB reads both documents in one snapshot transaction. Optional companion
  reconciliation finishes before this receipt is read. Intake catalog/outcome data
  remains intact, but an older service meal payload cannot override the receipt.
- Missing, incomplete, unversioned, or failed receipts become recoverable
  STATE_SYNC_UNAVAILABLE failures; no separate-read fallback fabricates success.
  The repository advertises this capability only when storage implements it.
  MongoDB requires transaction support (replica set/sharded cluster); unsupported
  transactions fail closed rather than returning a potentially torn response.
- Both existing food editors pass their original entry to the shared cloud edit
  helper. Changed/deleted originals are rejected before transport. Unrelated new
  records remain in the candidate; no second editor store or meal endpoint exists.
- The detailed editor retains grams, meal type, selected product, and input after
  failed writes or a detected stale original. Its UK/PL/EN conflict message explains
  reopening the current entry. A synchronous lock prevents double-save/delete;
  controls stay disabled until settlement. Old-account commands and late closed/
  unmounted-view notifications/search results are guarded. Delete failures are now
  visible even when the editor is closed. Drafts remain component state, not
  browser-persisted private data.
- Added 41 tests: every mutation response, service/repository failure contracts,
  isolated SQLite restore and independent-connection reads, PostgreSQL/Mongo driver
  contracts, stale original fields, draft retention, deliberate retry, duplicate
  clicks, owner-epoch changes, dismissed responses, and visible control states.
  Strengthened the existing canonical-meal audit without removing any check.
- Local checks passed on 2026-12-12: lint 0/0, 2702 tests in 286 files, build,
  contracts 180/180, architecture (840 modules, 3372 dependencies), dependency,
  cycle, dead-code, SEO, and bundle audits. Initial assets remain 3 with 160 JS
  chunks and 1112.67 KiB payload. Two existing Zod annotation warnings remain.
- At this checkpoint, atomic/monotonic writes remained open; the next checkpoint
  below addresses the existing write paths. Full-snapshot recovery consistency,
  legacy outbox receipts, draft retention across navigation/remount/refresh,
  scanner/photo lifecycle, and quick-editor pre-mutation account continuity remain.
  This checkpoint does not certify native Mongo/PostgreSQL behavior, phone/PWA/
  Telegram WebView layout/camera, live Telegram, production configuration, or CI.
- Changes remain local and uncommitted. No production calls, commit, push, or
  deployment. Frontend and backend must be released together after acceptance.

### Continuity Checkpoint: Atomic Versioned Meal Writes

- SQLite now acquires BEGIN IMMEDIATE before meal-source reads and expected-version
  validation. Whole-diary PUT reuses the existing meal transaction instead of its
  duplicate write path. Shared full-snapshot/water/fridge writes also validate under
  their write lock, so they cannot restore an obsolete meal snapshot by racing it.
- PostgreSQL captures the source version even when no client header was supplied.
  Both snapshot upserts use an atomic ON CONFLICT version predicate and RETURNING;
  a zero-row result is STATE_CONFLICT, not successful persistence. Combined user/
  profile saves roll the user change back when that snapshot predicate fails.
  Snapshot reads now take content and metadata from the same row.
- Mongo granular meal commands run their existing mutator only after capturing the
  source version in upsertMealStateInternal. All existing snapshot writes compare
  that version in the database, including an explicit null-version predicate for
  first creation. Duplicate initial state creation is a conflict. Meal mutations
  require a transaction and never replay outside one; the prior profile fallback
  remains unchanged in scope and keeps its guarded write ordering.
- All three adapters generate a strictly newer snapshot version from the stored
  version and server clock. Shared profile/water/fridge/snapshot writes and companion
  reconciliation use this rule too; equal milliseconds or clock rollback cannot
  silently restore the old version. Reward amounts, rules and prices are unchanged.
- Added 27 regression cases: real independent SQLite workers (two unversioned
  commands survive; one of two same-version commands conflicts), rollback/unlocking,
  same-millisecond/backward-clock writes, all seven meal storage commands, atomic
  SQL refusal and profile rollback, Mongo transaction/no-fallback/initial-state
  races, and progress metadata. Updated the existing source contract to require
  the stricter null-version guard; no assertion or quality step was removed.
- Prepared native QA coverage for two independent Mongo/Postgres connections,
  conflicting meal commands, consistent receipts, explicit retry, and duplicate-ID
  replay. Temporary draft/meal test users are not reused as community test users
  after deletion. Existing dedicated-target and production-refusal guards remain.
  This acceptance script was NOT run: no isolated native database was supplied.
- Local checks passed on 2026-12-13: lint 0/0, 2729 tests in 286 files, build,
  contracts 180/180, architecture (840 modules, 3375 dependencies), dependency,
  cycle, dead-code, SEO, and bundle audits. Initial payload remains 1112.67 KiB,
  3 assets and 160 JS chunks; the two existing Zod annotation warnings remain.
- Limits: PostgreSQL/Mongo behavior is covered by driver contracts, not actual
  native concurrency acceptance. Unversioned concurrent commands may be refused
  with STATE_CONFLICT and need an explicit retry; no automatic replay queue was
  added. Legacy transactionless Mongo profile compatibility is not an atomic
  multi-document guarantee. At this checkpoint, full-snapshot recovery consistency
  and outbox owner/receipt handling remained next; the checkpoint below addresses
  those paths. Navigation drafts and scanner/photo continuity remain open.
- No production calls, native DB run, external security/config certification,
  phone/PWA/Telegram smoke, commit, push, deployment, or new CI run occurred.

### Continuity Checkpoint: Snapshot Recovery And Owner-Bound Sync Queue

- Public full-snapshot reads now use one consistent database view: SQLite savepoint,
  Mongo snapshot transaction, and PostgreSQL repeatable-read read-only transaction.
  User/profile/meal/state/companion reads share the same session or connection;
  metadata is projected from the same state document/row as its contents. Acquisition
  or read failures produce recoverable STATE_SYNC_UNAVAILABLE, not a mixed receipt.
- Mongo full-snapshot recovery now requires transaction support (replica set or
  sharded cluster), as meal receipts already do. There is deliberately no unsafe
  transactionless read fallback. The existing profile-write compatibility path is
  not broadened or claimed to be atomic. Native deployment acceptance remains open.
- Snapshot HTTP reads and queued profile/food/water/fridge writes retain the
  original owner epoch. Snapshot reads and scoped water/fridge writes also bind
  expectedUserId for the server to check before reading or mutating state. Late
  responses, 401 refresh and same-user relogin cannot apply an old session's result.
  Reads, including uncached reads, reject versions below the accepted watermark.
- The existing Redux queue no longer converts a failed granular food command into
  whole-diary PUT. Queued entries/templates keep their own original IDs rather than
  looking up the newest optimistic item later. Intermediate meal receipts wait for
  the last queued food operation before hydration, preserving queued edit, clear
  and template-application intent. One successful autosave cannot clear unrelated
  failures or cache the whole unconfirmed UI state as a backend snapshot.
- Manual retry keeps its existing four sequential profile/meal/water/fridge saves,
  binds them to one owner/request/baseline, checks version progress between steps,
  then requires a canonical full reread before cache, outbox clearing and success.
  New edits, changed outbox, superseded requests, account transitions or incomplete
  reads preserve recovery instead of claiming success. Automatic edits during a
  manual retry stay pending rather than starting a competing write chain.
- Both protected refresh and explicit discard/pull reject newer local changes and
  superseded reads. Discard applies only to its unchanged starting state. A newer
  edit without a queued successor leaves a recoverable error, not endless syncing.
  Owner transitions reset only the existing memory-only aggregate outbox metadata;
  no canonical food/profile data or browser-persisted private draft is deleted.
- Canonical companion hydration now types its minimal required Redux state instead
  of importing the assembled app store. The existing helper is reused; no second
  hydrator, sync queue, persistent operation store or retry runtime was introduced.
- Added 61 regression cases for consistent storage reads/failures, owner-bound HTTP,
  stale/superseded reads, manual recovery, queue overlap and individual queued food
  intent. Native QA now also compares full snapshots with canonical meal receipts;
  the guarded QA script was NOT run because no isolated native DB was supplied.
- Local checks passed on 2026-12-13: lint 0/0, 2790 tests in 287 files, build,
  contracts 180/180, architecture (841 modules, 3393 dependencies), dependency,
  cycle, dead-code, SEO and bundle audits. Initial payload: 1115.04 KiB, 3 assets,
  160 JS chunks; the two existing Zod annotation warnings remain. No audit weakened.
- Limits: the four manual saves are not one atomic multi-slice transaction; a
  partial failure stays pending. The existing outbox is aggregate metadata, not a
  durable command log. At this checkpoint, navigation/remount/refresh drafts,
  scanner/photo lifecycle and quick-editor pre-mutation account continuity remained
  open; the next checkpoint addresses capture and quick-editor session boundaries.
  Real Mongo/Postgres,
  authenticated browser/phone/PWA/WebView, live Telegram, production configuration
  and external security acceptance were not certified by these local tests.
- This is a joint frontend/backend batch, not a deployed release. No production
  call, new dependency, commit, push, deployment or new CI run occurred. All earlier
  personalization, women-health/partner, community and character goals are retained.

### Continuity Checkpoint: Capture Lifecycle And Draft Session Boundaries

- Photo preparation, recognition and catalog matching retain the original owner
  epoch, including same-account relogin. Old compression/analysis/lookup responses
  cannot populate the next session or start its food write. Replacing/removing the
  photo or leaving the tool aborts the existing analysis HTTP request; this does
  not claim to undo work already accepted by the server/provider.
- The existing photo HTTP adapter accepts the existing optional cancellable owner
  scope and creates one for callers without it. It binds expectedUserId for the
  existing state controller to check before body/profile/meal access. Late replies
  and 401 refresh cannot return or replay another session's analysis. Language,
  review/correction, provider order and canonical confirmed-entry contracts remain.
- Scanner lookup and package-file reads check owner, mounted view and current
  request. Changed codes, hidden/closed views, replacement files and account changes
  invalidate older work. Manual and auto-intake share a synchronous write lock;
  duplicate clicks/decoded frames cannot start overlapping intake requests. Success
  still requires the existing backend outcome, not a local product candidate.
- Camera permission is acquired explicitly, then the stream is passed to the
  existing ZXing decodeFromStream engine. Stop, visibilitychange, pagehide and view
  cleanup release tracks; permission arriving after cancellation is released before
  decoder startup. Pending startup cannot overlap another start in the same view.
  Resuming visibility does not reopen the camera without an explicit user action.
- No-result timing starts after permission/decoder readiness, not during the
  permission prompt. Removed the delayed torch-probe callback; a stopped/replaced
  track cannot apply a late torch result. Stable preview sizing and language/theme
  styling remain unchanged. Canonical meal updates do not restart the decoder.
- The quick diary editor binds open/edit/delete/repeat/share actions to its owner
  epoch. A late save/delete cannot close a newer editor. Its original-entry stale
  guard and failed-save quantity/retry retention remain intact. Manual scanner
  fields also retain grams/nutrition when their existing form is hidden/reopened.
- Added 48 cases: 31 scanner interactions, photo owner/cancellation, photo HTTP
  transport and controller refusal, and quick-editor view/owner/retry continuity.
  Strengthened the existing language and mobile-scanner contract checks; no audit
  assertion or quality step was removed or relaxed.
- Local checks passed on 2026-12-13: 2838 tests in 289 files, lint 0/0, build,
  contracts 180/180, architecture (843 modules, 3418 dependencies), dependency,
  cycle, dead-code, SEO and bundle audits. Initial assets remain 3 with 160 JS
  chunks and 1115.11 KiB payload. Two existing Zod annotation warnings remain.
- Limits: camera behavior is simulated in jsdom, not certified on a real phone,
  PWA or Telegram WebView. Navigation/remount/refresh/relogin draft restoration is
  still OPEN: there is no canonical food-draft persistence contract yet. This batch
  adds no localStorage private-data store, parallel draft system, automatic food
  refresh, AI runtime or dependency. Writes already sent are not canceled/undone.
- No production/provider request, native Mongo/Postgres run, authenticated browser
  acceptance, external security/config audit, live Telegram, commit, push, deploy
  or new CI run occurred. Frontend and backend owner guards should ship together;
  earlier product goals and release/advertising restrictions remain in force.

### Continuity Checkpoint: Shared Profile Recovery Preserves Pending Food

- Inspection before adding durable food drafts found another existing loss path:
  profile-only, combined profile/user and water successes cleared the entire
  aggregate outbox. Their existing confirmation paths now share markCloudSliceSynced
  in the existing conflict-recovery module. A confirmed slice keeps unrelated
  pending changes and error status instead of claiming the entire account is synced.
- Legacy conflict recovery no longer fetches/applies a whole snapshot and clears
  the outbox itself. It calls the existing protected pullLatestCloudSnapshot engine,
  retaining owner/epoch, unchanged-source, version and superseded-read guards.
  Required profile/water/fridge records must be present; missing records cannot
  silently hydrate defaults. The existing reader now also validates fridge records
  and refuses a competing read during the existing manual retry chain.
- Profile conflict rebase still replays the original typed edit on fresh confirmed
  profile state when safe. Pending food or edits arriving during recovery refuse
  that automatic read/replay; they require existing explicit sync recovery. No
  second fallback engine, polling loop, replay queue or storage layer was added.
- Existing profile helpers retain a default owner epoch even without an explicit
  caller scope. The shared UI hook also binds ordinary action/profile/combined
  saves to its originating session, checks scope before work and application, and
  cannot publish an old session's late error to another account. Water/fridge
  helper completions retain their original scope too. Public call shapes remain
  compatible; the profile-action helper only gains an optional scope argument.
- Both existing profile HTTP write paths require a profile object, valid returned
  version and matching draft owner before either cache is touched. Combined saves
  also require the expected user. Default requests bind expectedUserId; older or
  foreign-session receipts and cross-account 401 replay fail closed. Only the
  server-returned profile enters the cache, never the submitted candidate.
- Added 89 tests: 45 real-store shared recovery/outbox cases, 27 profile HTTP cases,
  and 17 shared profile-hook interactions. Existing conflict tests now exercise
  actual authenticated Redux recovery instead of a dispatch-only spy. Onboarding
  fixtures supply real remote-cloud mode/versioned snapshots; all prior assertions
  about completed onboarding and preserved women-health answers remain covered.
  The quick-weight contract now requires protected owner-bound rebase and retained
  pending work; no quality step or contract assertion was removed or relaxed.
- Local checks passed on 2026-12-13: 2927 tests in 292 files, lint 0/0, build,
  contracts 180/180, architecture (846 modules, 3467 dependencies), dependency,
  cycle, dead-code, SEO and bundle audits. Initial payload: 1116.16 KiB, 3 assets,
  160 JS chunks. The two existing Zod annotation warnings remain.
- Durable food drafts remain OPEN. This checkpoint fixes a shared prerequisite,
  not draft persistence or route/refresh restoration. No new cloud draft schema,
  private browser store, photo upload store, DB table, provider or dependency was
  introduced. The owner was asked separately whether photo-draft restore needs the
  actual image or only reviewed ingredients/grams; no image-retention policy is
  assumed approved. Atomic save/clear, stable intake IDs and explicit discard must
  be addressed when the canonical food-draft contract is implemented.
- No production/API-provider call, native Mongo/Postgres run, authenticated browser
  or real-device/PWA/WebView acceptance, live Telegram, external security/config
  certification, commit, push, deployment or new CI run occurred. Earlier food,
  personalization, women-health/partner, community and character goals are retained.

### Checkpoint: Meal Entry Drafts D1

- Owner-approved D1 is implemented and locally accepted. Scope and evidence are
  in `docs/MEAL_ENTRY_DRAFTS_PLAN_2026-12-13.md`; native/device/live acceptance is
  not implied by this checkpoint.
- D1 saves/restores an explicit confirmed draft of an existing entry and finishes
  edit plus draft removal atomically inside the existing canonical meal writer.
  It does not claim automatic persistence of unsent inputs or photo/scanner/new-
  intake continuity. No raw image retention policy is introduced.
- The plan preserves ordinary writers, owner/revision guards, intake/AI/reward
  separation, all three adapters and the unchanged quality gate. Earlier goals,
  uncommitted changes and pending native/device acceptance remain intact.
- The existing editor now has backend-confirmed save/continue/discard commands,
  a compact diary entrypoint including view/discard of orphans, atomic apply to
  the same entry, and UK/PL/EN states. Private inputs are not persisted in browser
  storage and no extra meal/draft service or queue was introduced.
- Local browser acceptance found and fixed a real normalization mismatch: entry
  fingerprints now come from canonical backend DTOs, not reconstructed client
  display data. Original food facts are retained even when the display projection
  shortened ingredient/allergen data. Saved drafts do not count as consumed food.
- Local checks on 2026-12-13 passed: 3013 tests in 294 files, lint 0/0, build,
  contracts 180/180, architecture (852 modules, 3513 dependencies), dependency,
  cycle, dead-code, SEO and bundle audits. Initial payload: 1127.51 KiB, 3 assets,
  161 JS chunks; the existing two Zod annotation warnings remain.
- Playwright checked the real local API/SQLite path with synthetic auth, failure
  and retry, navigation return, reload/new fixture session, apply and orphan
  discard. The 18 component layouts (320/390/1280px, UK/PL/EN, both themes) had
  no horizontal overflow, 44px new targets, visible keyboard focus and no runtime
  errors. This is not a live-login or physical-device certification.
- Mongo/PostgreSQL native acceptance was prepared but not run without dedicated
  test databases. Production data, live Telegram, external security/config,
  physical phone/PWA/WebView and automatic unsent/photo/scanner/new-intake draft
  continuity remain open. No agent commit/push/deploy or new CI run occurred;
  the owner's new local `acf62d1` checkpoint was preserved during continuation.
- This is a meaningful frontend/backend batch: deploy both together only after
  the owner's separate command and remaining applicable acceptance checks.

### D1 Follow-Up: Repeat Use And Canonical Reset

- Fixed a reproduced save -> discard -> save break: an unchanged editor now
  resets from the canonical discard receipt, retaining its server fingerprint
  instead of returning to stale component props. Newer working inputs keep their
  original comparison guard and are not silently rebased onto another version.
- Discard is no longer blocked by invalid unfinished product input. Corrected
  replacement nutrition labels to the existing per-100 unit basis; calculations
  and intake totals were not changed.
- Added seven regression cases. A local real API/SQLite browser fixture changed
  the source from 100g to 125g, then confirmed a new 175g draft and applied it to
  the same entry after refresh. EN/dark/320px, UK/light/390px and PL/dark/1280px
  passed without overflow, runtime errors or external requests.
- Checks passed: 3020 tests in 294 files, lint 0/0, build, contracts 180/180,
  architecture (852 modules, 3514 dependencies), dependency, cycle, dead-code,
  SEO and bundle audits. Initial payload remains 1127.51 KiB, 3 assets, 161 JS
  chunks. The two existing Zod annotation warnings remain.
- No new schema, provider, dependency, commit, push or deploy. Existing native/
  device/live limitations remain; temporary browser fixture files/data were removed.

### D2 Local Checkpoint: Product Intake Drafts

- The owner approved `docs/MEAL_INTAKE_DRAFTS_D2_PLAN_2026-12-13.md` on 2026-12-13.
  Explicit selected-product save/restore/discard and atomic completion are now
  implemented in the existing meal JSON, storage transactions/CAS and intake API.
  There is no second editor/store/runtime, table, collection or dependency.
- ProductCard is shared by search/favorites/barcode results. Contextual save and
  the compact diary entrypoint work in UK/PL/EN and both themes; restored new
  additions are distinct from D1 edits. Retries retain their identity and frozen
  version; old Add callbacks cannot borrow a newly saved draft revision.
- Real local browser testing exposed and fixed an incorrect draft-only receipt
  check against mealUpdatedAt. Seven regression cases now distinguish draft-only
  global metadata from real intake time, including the first food entry.
- Real SQLite and Mongo/PostgreSQL driver contracts passed. Dedicated native QA
  scenarios are prepared behind the existing production-target guards, not run
  without separate QA databases. Secondary library/catalog failure cannot turn
  a confirmed food save into a duplicate intake retry.
- Local Playwright passed 18 viewport/theme/language combinations using synthetic
  authentication and the real local API/SQLite chain: save/failure/retry, navigation,
  F5/new fixture session, one intake after duplicate clicks, and empty-quantity
  save/discard/failure/retry. No overflow, runtime errors or external requests.
  Temporary fixtures/screenshots/QA data were removed; no live camera is certified.
- Full npm run quality passed: lint 0/0, 3268 tests in 297 files, build, contracts
  182/182 (two new D2 checks), security 0 vulnerabilities, architecture (856 modules,
  3564 dependencies), dependency, cycle, dead-code, SEO and bundle audits. Initial
  payload: 1131.79 KiB, 3 initial assets, 161 JS chunks. Existing Zod warnings remain;
  scanner/photo/Three remain outside the initial route.
- No D2 commit/push/deploy. Frontend/backend must release together after the
  owner's command. The isolated CI repair is not proof of a new green CI run.
  Native DB, phone/PWA/WebView, real camera, live Telegram and deployed acceptance
  remain open. No automatic unsent-input, multi-row composer, photo/camera restore
  or raw media retention is claimed; all earlier roadmap goals are retained.

### D2 Production Checkpoint: 2026-12-14

- The owner's pushed commit `7da10a8392ad889aacd27a0c6c891848983a9ecc` passed
  GitHub Actions quality run #5 (49232122775); the matching Vercel production
  deployment is READY. Read-only live frontend/backend checks passed 23/23.
- The approved real-account browser scenario passed six checks at 390x900px:
  login, explicit draft save, F5/session restore with the exact quantity, one
  canonical intake with atomic draft consumption, F5 food restore, and cleanup.
  Only one temporary QA food entry was created. Original food/library data stayed
  unchanged; a separate receipt read confirmed zero remaining QA records. Server
  rewards and bounded idempotency receipts were not manually rolled back.
- Corrected the live audit's stale plain-text canonical-link expectation to
  require the existing llms.txt Markdown H1/link; public-only and cloud-truth
  checks remain intact. Temporary probe removed; no tracked credentials, browser
  state, screenshots or QA data. No agent commit, push or deploy in this pass.
- Full local quality gate rerun passed: lint 0/0, 3268 tests in 297 files, build,
  contracts 182/182 and every existing audit; zero security vulnerabilities.
- Detailed evidence and the rejected initial zero-nutrient test fixture are in
  `docs/MEAL_INTAKE_DRAFTS_D2_PLAN_2026-12-13.md`. The bounded D2 production path is
  accepted, but this does not certify native QA databases, phone/PWA/WebView,
  camera or Telegram. Multi-row/photo drafts and never-confirmed inputs remain
  deferred; earlier roadmap and product goals remain active.

### Food Session And Composer Local Checkpoint: 2026-12-14

- Reproduced cross-session product-cache/history leaks and composer late-response,
  duplicate-click and stale-account submissions with failing interaction tests.
  The existing remote-state owner now exposes its session epoch, not a second
  session store or browser persistence key.
- All five existing food query surfaces use owner/session-scoped React Query
  keys: search, quick composer, command center, nutrition library and smart
  recommendations. Search rejects obsolete callbacks before transport and late
  responses before returning products. In-memory history/category changes also
  require their originating current session. Same-session navigation caching stays.
- This does NOT privatize the shared catalog. Backend visibility/moderation rules
  and approved public records are unchanged. A real isolated SQLite scenario
  proves author submission -> moderator approval -> another user's search/intake
  -> database restart, while the author's diary remains unchanged. Pending
  submissions are not exposed to another ordinary user; self-approval is refused.
- Composer keeps a synchronous pending lock, frozen explicit retries and stable
  per-row entry identities for corrected unsuccessful submissions. A successful
  response removes only unchanged submitted rows: newer edits, unfinished rows,
  replacement views and a changed meal context remain intact. Success still comes
  only from the existing cloud meal command. No new writer or backend contract.
- Regression coverage includes other-account/same-account-relogin cache isolation,
  all five real query surfaces, shared approved products, history, late responses,
  correction/retry identity, duplicate clicks, unfinished/newer rows, unmount and
  meal-context changes. This is local implementation, not a new CI/deploy verdict.
- Full npm run quality passed with exit 0: lint 0/0, 3297 tests in 300 files,
  build, contracts 182/182, SEO 19/19, security 0 vulnerabilities, dependency,
  cycle, dead-code, bundle and architecture audits (859 modules, 3610 dependencies,
  0 violations). There are 29 additional tests over the D2 acceptance baseline.
  Initial payload: 1131.80 KiB, 3 initial assets, 161 JS chunks; no new heavy
  vendor on the initial route. Two existing Zod annotation warnings remain.
- No multi-row cloud draft recovery, automatic input saving, media retention,
  product moderation bypass, new dependencies or AI/provider changes. Production
  data was not used for this package; native DB/device/PWA/Telegram limits remain.
- No fresh visual-browser, physical-device or production acceptance was performed
  for these local fixes. Temporary SQLite fixtures were removed, Git diff checks
  passed, and no credentials, attachments, logs, databases or build output are
  tracked. No agent commit, push or deployment; CI run #5 covers the prior commit.

### Shared Catalog And Recipe Publication: Approved Package

Owner requirement recorded on 2026-12-14: the product database is shared, not a
private catalog per user. A product contributed to the existing shared catalog
must be discoverable and usable by other users under its server visibility rules.
Personal meal history, favorites, drafts and pending submissions remain private.
Recipe sharing is voluntary and requires admin/moderator review before publication.

Gap confirmed before this package: `MealDayOverview.handleShareMealType` dispatched the legacy
`publishCommunityPost` reducer. The current community API exposes direct messaging
and a read-only archive, not a reviewed global recipe publication contract. A
per-account post/status is NOT evidence that another user can find the recipe.
The legacy action must not be certified as working public recipe sharing.

Separate package approved by the owner on 2026-12-14:

1. Keep the existing personal MealTemplate as the owner's reusable dish. Explicit
   Share opens a review of the recipe contents; no automatic publication after
   saving food, saving a template or generating an AI recipe. Do not copy health,
   family, private diary or profile data into the publication payload.
2. Extend the existing shared catalog/moderation boundary with a typed recipe
   publication and version contract after inspecting its storage fields. Reuse
   current ownership, audit, permissions and canonical food commands; never create
   a second recipe/community catalog or write publication through a whole snapshot.
3. Use server-owned private/pending/approved/rejected/withdrawn lifecycle semantics.
   Only OWNER/ADMIN/MODERATOR can review; ordinary users cannot self-approve or
   expose pending/rejected records. A refusal has an author-visible reason.
4. Require review of changed recipe content. An approved public version does not
   change silently while a revision is pending. An author may withdraw publication;
   this must not delete other users' already saved personal copies or food history.
5. Add discoverable approved recipes to the existing recipe search/library path.
   Another user can save a personal copy using the existing template API, or
   explicitly confirm an intake using existing meal commands. Saving a recipe
   must never be reported as eating it or as modifying the shared original.
6. Replace legacy Share only when the server returns a verified publication
   receipt. Include idempotent submissions, owner/version guards, concurrent review
   conflicts, honest pending/error/retry states, UK/PL/EN and compact phone layouts.
7. Prove author A -> reviewer -> reader B, rejected/unauthorized access, revision,
   withdrawal, persistence/reload and no duplicate intake in isolated tests. Run
   the full quality gate. Do not claim native Mongo/Postgres or production
   acceptance without the required separate environments and authorization.

The preceding session/composer fix did not implement recipe publication. The
separately approved implementation and its local evidence are recorded below.
No voice, payment, new AI runtime, raw media storage, commit, push or deployment
is authorized by this package. Earlier approved roadmap goals remain active.

#### Local Implementation And Acceptance: 2026-12-14

- Recipe publications extend the existing shared catalog's facts/version/audit
  records; no second catalog, database table or collection was introduced.
  A shared bounded contract removes media and unknown product/profile fields.
- The existing diary Share and personal-dish library open an explicit publication
  editor. A private template is saved through the canonical API when necessary;
  only a verified server receipt confirms submission, never a community reducer.
- Fresh server ownership/roles, optimistic versions, bounded idempotency receipts,
  transactional publication/version/audit writes, and safe unavailable errors
  protect submit, review and withdrawal. Only OWNER/ADMIN/MODERATOR can review;
  rejection requires a reason. No nontransactional Mongo fallback is permitted.
- Public readers receive only the approved snapshot. Pending/rejected edits do
  not replace it; withdrawal hides it without deleting readers' personal copies
  or diary entries. Recipe records are excluded from ordinary product searches
  and cannot be reviewed through the ordinary product-review endpoint.
- Existing Recipes now includes Shared recipes and My publications; the existing
  admin moderation queue includes recipe review. UK/PL/EN, both themes, bounded
  pagination, Unicode title search, pending/error/retry/conflict states and 44px
  primary controls are implemented. Mobile tab labels wrap instead of clipping.
- Save to my dishes uses the existing private template API, not an intake command.
  Copy identifiers include the reader because SQL template IDs are global; two
  readers can independently save the same approved version. Eating remains an
  explicit action through the existing library and canonical meal-state API.
- Tests cover private/public separation, revisions, rejection/withdrawal, fresh
  permissions, owner binding, competing decisions, identical concurrent retries,
  rollback, restart/restore, pagination, Unicode search and defensive receipts.
  PostgreSQL/Mongo driver contract tests check transaction/session/CAS behavior.
- Local Chromium component-flow acceptance passed 18 combinations: 320/390/1280px,
  light/dark, UK/PL/EN. Synthetic accounts used real local authentication, HTTP
  routes and isolated SQLite: submit -> F5 -> pending hidden from another reader
  -> moderator approval -> personal copy -> explicit diary intake -> withdrawal.
  Reader copies/history survived withdrawal; tab hit areas and arrow/Enter focus
  passed, with no horizontal overflow, browser errors or external requests.
  Mobile/desktop screenshots were visually inspected. This is not a full app-shell,
  physical-device, scanner-camera, PWA-update or Telegram acceptance run.
- Full `npm run quality` passed: lint 0 warnings/0 errors, 3345 tests in 303 files,
  build, bundle, SEO (19), dependencies/security (0 vulnerabilities), cycles,
  dead-code, architecture (867 modules/3690 dependencies), contracts 184/184.
  Initial payload is 1131.91 KiB, 3 initial assets, 166 JS chunks; the existing
  large lazy 3D chunk remains accepted. Two pre-existing Zod annotation warnings
  remain. New recipe screens stay lazy; no dependencies/providers were changed.
- Native Mongo replica-set/PostgreSQL acceptance and production smoke remain
  unverified without separate test databases/deployment authorization. Deploy
  frontend/backend together, then verify the approved synthetic-account journey;
  previous CI run #5 does not certify these uncommitted changes. Temporary browser
  fixtures, screenshots and isolated SQLite data were removed. No commit/push/deploy.

### Shared Catalog Follow-Up: Complete Mongo Search Reads

- Reproduced a false-empty lookup: Mongo selected only the newest 500 catalog
  documents before applying search, ownership and status filters. Older approved
  shared products, personal submissions and filtered moderation results could
  therefore disappear even though they existed in the canonical database.
- The existing Mongo reader now iterates its cursor until the requested number
  of matching results or exhaustion. It pushes safe visibility/owner predicates
  into the existing indexed query, preserves status normalization and exact
  literal/Unicode matching, and never materializes the entire catalog array.
  Cursor cleanup covers early completion, exhaustion and failed reads; failures
  propagate instead of becoming successful empty results. No writer/API changed.
- Eleven isolated driver-contract regressions cover records beyond the old cap,
  UK/PL/EN, brand/barcode/category tokens, literal punctuation, private/rejected
  records, legacy pending normalization, moderator permission, result limits,
  query ownership and cursor lifecycle. They do not certify a native Mongo server.
- Full `npm run quality` passed: lint 0/0, 3356 tests in 304 files, build, bundle,
  SEO 19/19, dependencies/security (0 vulnerabilities), cycles, dead-code,
  architecture (868 modules/3697 dependencies, 0 violations), contracts 184/184.
  Frontend bundle remains unchanged: 1131.91 KiB, 3 initial assets, 166 JS chunks;
  the two existing Zod annotation warnings remain. No UI/AI/dependency changes.
- At this checkpoint, duplicate suggestions still independently preselected 250
  candidate products in all three adapters. The next checkpoint addresses that
  separate path; it was not covered by search-read acceptance. Native DB performance,
  production, real-device/PWA/WebView and live Telegram checks remain unverified.
- Previous local publication/session work is preserved. No production data was
  used; isolated temporary test folders were removed. No commit/push/deploy.

### Shared Catalog Follow-Up: Complete And Private Duplicate Suggestions

- Continuation started from clean master `2b1fb10`, with the prior package pushed
  by the owner. No new GitHub Actions/deployment result was verified in this pass.
- Failing regressions confirmed a separate 250-product preselection cap in all
  adapters. Visibility also ran after the final match limit, so another author's
  private candidates could hide valid shared/owned matches. More importantly,
  successful product submissions returned raw duplicate candidates, including
  another author's pending/rejected products, without the lookup's privacy filter.
- SQLite, PostgreSQL and Mongo now use one existing-heuristic matcher extracted
  from the three identical implementations. Visibility, recipe/source exclusion
  and matching run before the requested result limit. Mongo keeps the existing
  streaming cursor/cleanup behavior; no unbounded Mongo result array is introduced.
  SQL still uses its existing read path; native DB/load performance is not certified.
- Duplicate lookup and submission share the same viewer-bound query and defensive
  response filtering. Preview-cache keys include userId; submission always reads
  fresh storage instead of reusing an older preview. No viewer means approved-only
  candidates. UK/PL/EN, diacritics, literal punctuation, substring/token matching,
  barcode normalization and leading zeroes retain their previous semantics.
- Added 52 regressions: isolated SQLite plus Mongo/PostgreSQL driver contracts,
  older records, private-result starvation, independent user caches, exclusions,
  empty queries, cursor stop/failure cleanup, submission privacy, fresh reads and
  failed-read-before-write ordering. Real local HTTP lookup/submission responses
  and SQLite restart preserve the results without creating diary intake.
- Full `npm run quality` passed: lint 0/0, 3408 tests in 305 files, build, bundle,
  SEO 19/19, dependencies/security (0 vulnerabilities), cycles, dead-code,
  architecture (870 modules/3714 dependencies, 0 violations), contracts 184/184.
  Frontend bundle is unchanged: 1131.91 KiB, 3 initial assets, 166 JS chunks;
  the two pre-existing Zod annotation warnings remain. No UI, AI, dependency,
  schema, endpoint or environment changes, and no existing quality check weakened.
- These are advisory duplicate suggestions, not a new uniqueness constraint or
  proof of exactly-once product creation. At this checkpoint, contribution-form
  session continuity and write/retry recovery remained separate work. Native Mongo/Postgres,
  production, device/PWA/WebView and Telegram acceptance remain open; earlier
  product goals stay active. No production data was used. Temporary SQLite/test
  directories were removed, with no tracked private/generated artifacts. No agent
  commit, push or deployment; the implementation remains local and uncommitted.

### Catalog Contribution Form: Local Session And Receipt Safety

- Reproduced immediate duplicate submissions, old-account retries, lost newer
  working inputs and unscoped responses. The form now captures the existing owner
  epoch, checks the authenticated user and mounted view, synchronously locks writes,
  retries the frozen payload, and clears only the unchanged submitted form.
- Own submissions and duplicate hints use the existing React Query cache with
  owner/epoch keys and cancellation. The existing 280ms input debounce remains;
  obsolete hints hide immediately, with honest read errors and read-only retry.
  A failed follow-up list read cannot turn a confirmed creation into a failed write.
- Catalog API calls reuse the existing scoped requestRemote transport, disable
  automatic POST replay, send expectedUserId and require viewer-bound, structurally
  valid catalog responses. Confirmation checks the returned owner, normalized name,
  unit and macros. Wrong/private/malformed responses fail closed instead of showing
  an empty catalog or success. No second transport/cache or browser draft storage.
- POST /api/foods/submissions requires matching query/body ownership before the
  service runs; the query is checked before body reading. List/hint responses carry
  viewerUserId and no-store headers. The scanner's existing catalog-only retry also
  passes its captured owner and has a synchronous lock, without repeating intake.
  Frontend/backend must deploy together; old unbound POSTs are refused, not replayed.
- Added 42 regressions (form, transport, controller/service and scanner caller).
  Local Chromium passed 18 combinations: 320/390/1280px, light/dark, UK/PL/EN,
  real local authentication/HTTP/SQLite, old shared duplicate -> controlled refusal
  before write -> one retry -> retained newer fields -> F5 -> late private reply
  after owner change. Each case created one catalog record and no diary food.
  Keyboard focus, 44px primary controls and no horizontal overflow passed; four
  screenshots were inspected, with no browser runtime errors or external requests.
  This is component-flow evidence, not live login, real camera or device acceptance.
- Full npm run quality passed: lint 0/0, 3450 tests in 307 files, build, bundle,
  SEO 19/19, dependencies/security (0 vulnerabilities), cycles, dead-code,
  architecture (872 modules/3732 dependencies, 0 violations), contracts 184/184.
  Updated two audit source anchors to the new safe copy/query states, retaining
  the infrastructure-message bans and adding raw-query-message exclusions.
  Initial bundle: 1131.91 KiB, 3 assets, 166 JS chunks; two existing Zod warnings.
- **Open at this checkpoint: atomic catalog creation / uncertain retry.** An isolated SQLite
  probe forced an audit failure: the failed command left one product, and retry
  created a second. Current product/version/audit writes are separate; UI locks
  do not prove idempotency after a committed write and lost response. The browser
  failure above was deliberately BEFORE writing, not proof of this missing guarantee.
- Temporary browser/probe files, screenshots and isolated databases were removed.
  Earlier local changes are preserved. No production data, new dependency, AI,
  schema, commit, push, deployment or new CI result. Native Mongo/Postgres, PWA,
  device/WebView and live Telegram checks remain open. No full release verdict.

### Atomic Catalog Creation: Approved Package

Status: owner approved on 2026-12-14; implemented and verified locally in the
separate package below. Not a production/native-database acceptance verdict.

1. Keep the existing POST/catalog boundary. Bind a stable requestId to the owner
   and normalized command; preserve it across retries of that same intent. Carry
   the same catalog intent through form, scanner retry and existing intake outcomes
   without logging food twice or adding another writer/endpoint.
2. Store the immutable request/hash receipt in existing catalog version data;
   bind the product ID to owner/request. An identical replay returns confirmation;
   changed content under the same identity conflicts. Do not overwrite moderation.
3. Write product, initial version and audit atomically through SQLite transactions,
   one PostgreSQL connection or one Mongo session. Fail unavailable capabilities
   explicitly; no fallback to the old separate writes and no new tables/services.
4. Preserve permissions, existing limits, shared visibility and advisory matching.
   Replays must not create another product/version/audit or count as a new submission.
   Do not add a blanket name/barcode uniqueness policy or browser-stored private inputs.
5. Bind both client callers and receipt validation to the acknowledged request.
   Preserve corrected/new working forms, owner epochs and honest recovery; never
   resolve an uncertain save by inventing a success or automatically creating a new intent.
6. Prove rollback, committed-but-lost response/retry, concurrent commands, changed
   payload/owner, restart and scanner/intake separation on isolated SQLite and driver
   contracts. Native DB acceptance needs dedicated QA targets. Run full quality and
   local browser acceptance, remove temporary artifacts. No commit/push/deploy.

Local implementation and evidence:

- The existing submitCatalogProduct path now requires a requestId, derives an
  owner/request-bound product ID, and calls the existing platform repository's
  capability-checked atomic catalog operation. No fallback to separate writes.
  The shared catalog submission policy owns command normalization hashes and
  immutable receipts inside the initial catalog_product_versions snapshot, not
  public product facts or a second receipt table. Old records are not rewritten.
- SQLite uses BEGIN IMMEDIATE; PostgreSQL locks the fresh owner row and writes
  through one connection; Mongo uses a real owner revision write lock and required
  snapshot/majority transaction. Eligibility and daily quota are checked inside
  these transactions. An identical replay returns the original accepted snapshot
  before the quota check; changed content conflicts. Current moderation is not
  rewritten. Own/public lists remain authoritative for the latest review state.
- Form retries retain one requestId and frozen command; submitting an unchanged
  failed form again also retains it. New edited intents get a new identity.
  Scanner intake and catalog-only retry share the intake idempotency key. Both
  server and browser validate the catalog acknowledgment, while unconfirmed
  catalog receipt metadata cannot undo a separately confirmed meal.
- Added 54 regressions: isolated SQLite rollback after each of the three writes,
  post-commit response loss and retry, concurrent requests/quotas, restart,
  owner/command/receipt mismatches, fresh bans/unverified/deleted accounts,
  moderation preservation, missing capabilities, form/API/scanner intent binding
  and intake/catalog separation. Mongo/Postgres tests are driver contracts only.
  The existing guarded native QA script now includes two-connection catalog
  concurrency, quota, restart and replay cases; no dedicated targets were used.
- Local Chromium passed 18 cases: 320/390/1280px, light/dark, UK/PL/EN, using
  real local AuthService, HTTP routes and isolated SQLite. Each initial submission
  actually committed before a synthetic 503; retry acknowledged the same product
  and request, kept newer working inputs, restored the one record after F5 and
  created no diary food. Four screenshots reviewed; focus, >=44px primary action,
  no horizontal overflow, no runtime errors and no external browser requests.
  This verifies the component flow, not full-app or real-device acceptance.
- Full npm run quality passed: lint 0/0, 3504 tests in 309 files, build, bundle,
  SEO 19/19, dependencies/security (0 vulnerabilities), cycles, dead-code,
  architecture (875 modules/3760 dependencies, 0 violations), contracts 185/185.
  Initial payload 1132.37 KiB, 3 assets, 166 JS chunks; two existing Zod annotation
  warnings remain. One new contract check protects atomic catalog receipts.
- Temporary browser sources, screenshots and isolated databases were removed.
  No new tables, services, dependencies, env variables, browser private-data store,
  commits, push or deployment. Frontend/backend must deploy together; stale clients
  without requestId fail closed. Native MongoDB replica-set/PostgreSQL, live
  production, real-device/camera, PWA, WebView and Telegram checks remain open.

## Retained Product Depth And Ecosystem Backlog

The earlier roadmap also retains the following targets. Recheck current coverage
before scheduling gaps; this list is not a claim that existing features are absent
or a reason to expand scope before core journeys are reliable.

- Goal-based adaptive calories, target-weight/body progress, activity-informed
  adjustments, and understandable trend explanations for loss/maintenance/gain.
- Fast typo-tolerant search, synonyms, restaurant/home-dish coverage, favorites,
  repeat meals, editable entries, and recipes/goal-based plans with import.
- Barcode coverage and source confidence, fast retry, and safe caching of recent
  confirmed product data; cached reads must not imply a confirmed cloud save.
- Daily/weekly/monthly calorie, macro, and micronutrient reporting, allergen and
  ingredient restrictions, editable estimates, and concrete goal-aware next steps.
  Do not present intake gaps or photo guesses as diagnosed deficiencies.
- Contextual habit support and proactive coaching with user-controlled timing,
  preferences, and workload; optional community/challenges must help core use.
- Workout/activity logging, Apple Health / Google Fit / wearable integrations,
  and data import/export remain longer-term targets, not promised integrations.
- Account deletion/export, secure image handling, cross-device restore/conflicts,
  API/service boundaries, and measured background-job/caching/rate-limit needs.
- Observability for cloud failures, search latency, scan success, and recommendation
  quality, with no unnecessary sensitive-data collection or duplicate services.
- Frequent actions should take 1-2 taps and common food entry at most 3 where
  practical. Avoid blocking routine forms; show progress, uncertainty, and recovery.

## Stage 2: Characters And Studio

1. Consolidate supported kinds through one canonical shared contract consumed by
   types, validators, onboarding, and server catalog; add a consistency guard.
   Inspect existing contracts before adding a generator or registry.
2. Define category, one-line personality in UK/PL/EN, glow color, asset, and
   availability: free, coins, premium, achievement. Keep character and skin
   distinct, migrating existing selections and purchases without loss.
3. Inventory the 53-character asset pack, map images by canonical ID, prepare
   full-body framing and greeting/thinking/happy/water/sleep states, and retain
   a lightweight working avatar fallback. Generate missing assets only as needed.
4. Expand the catalog; balance prices against real server-controlled coin income.
   Add translated achievements/rewards, never client-authoritative grants.
5. Complete categories, search, ownership/access filters, sorting, stable preview,
   and mobile/desktop full-body tiles without nested-scroll or layout jumps.
6. Reuse the same assistant identity/render contract across shop, chat, Home,
   onboarding, landing, and the supported Telegram surface. Do not promise web
   animation capabilities inside Telegram without platform support.
7. Connect personality to safe, user-appropriate tone and optional humor.
   Preserve goals, memory, support style, tools, and reminder truth across skins.
8. Present the collection during onboarding with honest locks and availability.
9. Implement voice/greetings/animations/themes through working paths, or remove
   unsupported promises and controls.

Acceptance: selected character/skin survives refresh/relogin, appears on the
relevant surfaces, and has consistent accessible phone/desktop previews.

### Stage 2.1 Local Checkpoint: Shared Kind Contract

- `contracts/assistantCompanionKinds.json` is the canonical kind registry: 40
  catalog kinds and the legacy-only dog kind. Runtime allowlists and TypeScript
  unions derive from its keys, without a generator or second handwritten union.
- Profile/catalog types, frontend profile normalization, both onboarding readers,
  SQLite normalization, server catalog validation, and companion API receipt
  validation consume this contract. The old compatibility reader no longer drops
  the 11 supported kinds missing from its private list.
- Catalog kinds are not ownership grants. Startup rejects unknown/legacy kinds
  in new catalog offers; response validation rejects arbitrary identifier strings
  instead of accepting any value matching a naming regex. Legacy reads remain valid.
- Guard tests compare frontend/server catalogs against the registry, reject
  prototype-like/unknown values, cover every kind in profile/onboarding/API reads,
  and restore every existing kind through a real isolated SQLite restart without
  changing the saved balance. Existing renderer tables stay exhaustively typed.
- Fixed runtime Docker packaging: copy `contracts` alongside `server`. The server
  already depended on shared onboarding code, so omitting the directory could break
  container startup. Tests check the final COPY stage and run shared modules from
  an isolated folder without frontend source or development dependencies.
- Checks passed: lint 0/0, 2574 tests in 283 files, build, contracts 180/180,
  architecture (837 modules, 3331 dependencies), dependency, cycle, dead-code, SEO,
  and bundle audits. Initial payload: 1111.87 KiB, 3 initial assets, 160 JS chunks.
  The two pre-existing Zod build annotation warnings remain.
- Docker CLI was unavailable: no image build/container boot was certified. No
  native MongoDB/Postgres acceptance, production API, new CI run, deploy, browser,
  real-device/camera, or live Telegram delivery check was performed for this batch.
  The Stage 1 visual acceptance and earlier continuity workstream remain open.
- No changes to prices, rewards, entitlements, AI providers, or visual design in
  this batch. Character/skin metadata, assets, personalities, and studio expansion
  remain later Stage 2 work; do not mark the whole stage complete.
- The reported 53-character pack was not present among raster assets in `src` or
  `public`; its location was requested from the owner for the asset-integration batch.
  Changes remain local and uncommitted; keep private attachments out of commits.

## Stage 3: Commercial And Public Experience

1. Add truthful free/premium pricing in UAH after approval of prices and exact
   entitlement scope. No placeholder purchase promises.
2. Add 8-12 useful FAQ entries, contacts, support/social links, and footer.
3. Prepare privacy, terms, public offer, and refund pages for qualified legal
   review using the owner's actual business details.
4. Implement registration consent and applicable cookie/measurement controls,
   plus clear wellness/medical limitations. Do not default-enable tracking.
5. Verify crawlable public content, social previews, prerender needs, skip link,
   and light/dark contrast without regressing current startup performance.

Acceptance: users understand the offer, price, support, and data/payment
conditions. Implementation cannot invent legal or business decisions.

## Stage 4: Security And Privacy

1. Implement the owner-approved age policy, 16+ or 18+, consistently.
2. Audit/remove the 10-character password ceiling; align client/server validation,
   copy, existing-account compatibility, and tests.
3. Audit first-registration owner bootstrap; replace unsafe automatic OWNER
   assignment without locking out the legitimate existing owner.
4. Enforce real admin 2FA with recovery and failed-auth behavior, rather than
   treating a twoFactorRequired flag as completed protection.
5. Verify health-backup encryption and restore, explicit marketing consent,
   minimal family data, and honest unknown profile values instead of fake defaults.
6. Carry forward and validate the P0 findings referenced by the owner's
   2026-12-09 audit; never silently mark unverified findings closed.

Acceptance: auth and sensitive-data flows are verified, not merely configured.
Confirmed P0 findings are handled before lower-priority polish.

## Stage 5: Payments And Premium

1. Integrate the owner-selected payment provider through the existing backend.
2. Verify checkout, signed webhooks, idempotency, and server-side entitlements.
   Apply agreed premium access without corrupting coin-based ownership.
3. Remove or clearly mark existing $7.99/$14.99 offers while payment is not live.
4. Implement coin sales only if chosen by the owner; otherwise keep earned coins.
5. Support failed/pending payments, cancellation, renewal/expiry, and refunds with
   correct access revocation and no loss of separately owned items.

Acceptance: test payments and lifecycle events produce the right access exactly
once; UI reflects backend entitlement truth and working cancellation.

## Stage 6: Analytics And Advertising

1. Choose Meta Pixel/CAPI or GTM/GA4, preserve UTM attribution, verify domain setup,
   and confirm existing PostHog delivery without leaking health/personal fields.
2. Measure landing -> registration -> onboarding -> purchase with consent-aware,
   minimal payloads. Validate network requests, not only installed snippets.
3. Change CSP only for verified necessary destinations after analysis; no blind
   CSP/CORS loosening or HSTS preload shortcut.
4. Shorten the funnel and remove claims unsupported by actual functionality.
5. Start a small-budget campaign only after channel/budget approval and the
   advertising acceptance conditions pass.

Advertising GO requires verified core journeys, a truthful offer, approved legal
and age decisions, working payment/cancellation where sold, consent-aware funnel
measurement, and no open confirmed release-blocking safety/privacy defects.

## Stage 7: Continuous Quality And Live Acceptance

- Preserve current performance; use bundle/mobile measurements to justify changes,
  not aggressive rewrites for a cosmetic Lighthouse score.
- Keep dead-code/library cleanup scoped. Validate Madge server coverage without
  weakening the existing dependency-cruiser cycle gate.
- Make the PWA/Capacitor product decision explicitly, preserving recovery paths.
- Verify landing promises against authenticated behavior, login/cloud restore,
  and the dedicated test-account journey. Keep credentials out of tracked files.
- Run the requested IA-CARS authenticated audit as a separate evidence-based pass.
- Use local lint/tests/build and relevant audits per batch, green CI after push,
  and live smoke after deploy. Report unperformed external security/config/device
  checks separately; local success is not a production verdict.

## Owner Decisions Still Required

1. UAH prices, exact free/premium entitlements, and payment provider
   (LiqPay, Fondy, or WayForPay).
2. Age policy: 16+ or 18+.
3. Legal/accounting review and actual FOP/TOV business details.
4. First advertising channel and approved test budget.
5. Whether coins can be purchased or only earned.
6. Whether narrowly scoped one-time legacy browser-key cleanup is authorized.
7. Whether PWA/Capacitor remains part of the supported product scope.

Unresolved decisions are not permission to charge money, change access, delete
user data, enable marketing sync/pixels, or publish unreviewed legal claims.

## Delivery Rules

- Stage 1 starts first; Stage 2 can proceed while owner decisions are prepared.
  Keep the continuity workstream active. Stages 3-5 delivery depends on relevant
  decisions; Stage 6 must pass before advertising; Stage 7 runs throughout.
- Work locally in substantial, independently verified logical batches. Do not
  commit/push each small fix or combine unrelated stages just to publish.
- Announce meaningful checkpoints. Commit/push/deploy only after the owner's
  explicit command; commit messages must be exactly `smart-nutrition`.
- Keep secrets, private attachments, and local Codex runtime artifacts out of commits.
