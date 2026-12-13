# Meal Entry Draft Continuity: D1

Status: implemented and locally accepted on 2026-12-13. Native database, physical
device and production acceptance remain separate; this is not a release verdict.

## First Deliverable

An authenticated user can explicitly save an unfinished edit of an existing diary
entry, leave the page, refresh or sign in again, then continue that confirmed draft.
The draft is not food intake. Applying it edits the same entry and removes that
specific draft atomically. Discard is a separate backend-confirmed action.

D1 is explicit Save Draft, not automatic persistence on every input change. Automatic
continuity for unsent inputs, photo preparation, scanner/manual creation and new
intake remains a later package. D1 must not claim those cases are solved.

## Inspection Findings

- `useMealEntryEditor` holds grams, meal type, replacement product and query in
  component state. Opening currently resets them; route remount loses them.
- The existing profile/onboarding draft is questionnaire-specific. Reusing its
  field or creating browser persistence would create the wrong ownership boundary.
- Existing meal add/delete/template commands already reuse canonical storage
  mutation helpers and consistent receipts. Whole-meal replacement can still erase
  an added draft field unless preservation is implemented in the same writer.
- SQLite splits meal state into rows/context; adding a TypeScript field alone
  would not prove restore. Mongo/Postgres also have their own normalizers.
- Clearing a draft in a separate request after confirming an edit leaves a failure
  window. The finish operation must perform both changes in one existing database
  transaction/CAS writer, with an explicit receipt.

## Canonical Ownership

- Extend the existing meal snapshot with bounded, owner-scoped `entryDrafts`.
  No new database table/collection, separate store, general draft service or queue.
- Persist at most 10 drafts per owner, one per existing meal entry. Refuse an
  over-limit addition; never evict another draft or silently expire user work.
- Use one shared contract under `contracts` for validation/types; consume it in
  frontend normalization, backend validation and all three existing adapters.
- A draft contains a stable entry id, server-bound owner, revision, request identity,
  server timestamp, original-entry fingerprint, grams (including unfinished empty
  input), meal type, replacement product and search query.
- Bound all data. Preserve nutrient values and ingredient/allergen facts needed by
  the existing Product contract. Do not retain image URLs, data URLs, raw files,
  arbitrary unknown fields or transient search results in draft payloads.
- The original-entry fingerprint is generated/checked on the backend using a
  deterministic canonical representation. It must detect nutrition/quantity/type
  changes; it must not require storing another copy of a private image.
- Canonical entry DTOs include a server-recomputed `draftFingerprint`. The editor
  uses that token instead of reconstructing it from lossy display normalization.
  For the unchanged original product, save preserves the server's full bounded
  ingredient/allergen facts rather than a shortened client display projection.
- Drafts never enter `meal.items`, nutrient totals, rewards, streaks, reports,
  recommendations or assistant/Telegram intake context. Test these projections.

## Backend Changes

1. Extend existing `state.routes`, controller, service and repository boundaries
   with owner-bound draft save/discard commands. Prefer explicit new meal-domain
   routes such as PUT/DELETE `/api/meal-entry-drafts/:entryId`.
2. Add granular PATCH `/api/meal-entries/:entryId` to the same canonical meal
   mutation path for editing an entry, optionally finishing a saved draft. This
   is an extension of the existing entry commands, not another meal/intake system.
3. Use current authentication, expectedUserId, original frozen state version and
   per-draft revision. Reject an unknown/deleted entry, wrong owner, stale original
   or changed draft before writing. Unknown routes on old backends fail closed;
   never retry them through whole-profile or whole-diary replacement.
4. Reuse SQLite meal transactions, Mongo snapshot/transaction CAS and PostgreSQL
   existing atomic version predicates. Read/check/mutate under those boundaries;
   do not assemble an unprotected read-modify-write in the service.
5. Ordinary meal/profile/water/fridge/snapshot writes must preserve stored drafts.
   Do not accept client-supplied draft deletion/replacement through legacy whole
   state payloads. Scope any import/backup compatibility explicitly and test it.
6. Save/discard changes only draft data and the authoritative global version.
   It must not pretend intake changed, reconcile food rewards or update a logged
   food timestamp. Reuse existing writer metadata options where possible.
7. Finish compares the original entry and expected draft revision, edits the same
   entry, then removes only that revision in one transaction. Failure rolls back
   both. Another draft/newer revision must remain untouched.
8. Use a stable request identity for deliberate retry. Replaying a confirmed save
   or finish must not create another food entry, charge anything or award twice.
   A reused identity with different content must conflict.
   Keep the last 64 command acknowledgements in the existing meal JSON, separate
   from the ten active drafts. Evicting an old acknowledgement never evicts a
   draft; an unknown retry still faces its original frozen state version and
   revision checks, so there is no unconditional overwrite/replay fallback.
9. Return canonical versioned meal/draft state through the existing consistent
   receipt mechanism. Advertise optional repository capabilities only when the
   selected adapter implements them.

## User Path

- Keep the existing detailed editor and its failed-save, stale-original, owner-
  epoch, duplicate-command and dismissed-view guards.
- Add compact Save Draft, Continue Draft and Discard controls with UK/PL/EN labels,
  accessible focus/hit areas and readable light/dark states.
- Saving and failure are visible. Saved means a matching canonical receipt, not
  merely starting a request or caching local fields. Do not promise recovery of
  edits that have not been confirmed by the backend.
- A confirmed draft restores automatically when that entry's editor is reopened.
  Keep the current canonical diary unchanged until the user applies the edit.
- Provide a compact entrypoint in the existing meal workspace for saved drafts,
  including drafts whose entry was subsequently deleted. An orphan is viewable/
  discardable, never silently recreated as new food.
- Closing the editor must not silently delete a saved draft. Explicit discard
  keeps the draft visible until backend confirmation; failure remains retryable.
- A changed/deleted original keeps the draft and explains the conflict. Do not
  silently apply stale values to the latest entry or discard user work.
- Late receipts cannot replace newer working inputs or close another editor.
  Account switches and same-user relogin invalidate the old view's commands.

## Verification And Completion

- Contract tests: strict shape/limits, owners, media exclusion and preserved food
  facts. Ensure drafts cannot appear in AI/report/reward/intake projections.
- Real isolated SQLite tests: save, close/reopen storage, restore, discard, stable
  retry, ordinary-writer preservation, atomic finish rollback and competing writes.
- Mongo/Postgres driver contracts for the same transaction/CAS/preservation rules.
  Prepare native acceptance using the existing dedicated-target guards; do not
  use production connections or claim native acceptance without a QA database.
- Controller/HTTP tests: binding before body processing, 401/account changes,
  old backend 404, missing/older receipts, conflict and no replacement fallback.
- UI tests: remount with confirmed cloud state, save/discard failure, pending and
  restored values, stale/deleted originals, duplicate clicks, newer edits and
  unrelated pending outbox work. Keep all existing tests and audit assertions.
- Run lint, full tests, build, and the existing offline contract/architecture/
  cycle/dependency/dead-code/SEO/bundle audits. Report security/config/device/live
  checks separately when unavailable; do not equate local green with release.
- Browser acceptance: 320/390px and desktop, UK/PL/EN, both themes, keyboard/focus,
  navigation away/back and refresh after confirmed save. No new eager scanner,
  photo or Three imports. Real phone/PWA/WebView remains a distinct acceptance.
- No commit, push or deployment in D1 without a separate explicit request. Ship
  frontend/backend together after acceptance. Earlier roadmap goals remain open.

## Local Acceptance Evidence

- Shared contract, three existing storage adapters, repository/service/controller
  and owner-bound routes are implemented. No new table, collection, dependency,
  browser private-data store, AI provider or parallel command runtime was added.
- Save/discard advance the global version, not `mealUpdatedAt` or intake. SQLite
  also leaves normalized food rows and their timestamps untouched. Apply changes
  the same entry plus removes only the expected draft in one transaction/CAS.
- Isolated real SQLite tests cover restart, concurrent workers, rollback, replay,
  legacy-writer preservation, orphan discard and complete food facts. Mongo and
  PostgreSQL have driver-contract tests; dedicated native QA was extended but
  NOT run without separate test database connections.
- Existing editor plus a compact diary draft list are connected in UK/PL/EN.
  Tests cover remount/restore, failures, duplicate clicks, newer working inputs,
  owner/relogin guards, canonical acknowledgements, unsupported-backend failure,
  the ten-draft limit and preservation of unrelated pending outbox work.
- Local Playwright component smoke used the real API/controller/service/SQLite
  path with synthetic local authentication. It passed save/failure/retry, leaving
  and returning, reload/new fixture session, atomic apply, and orphan discard with
  failure/retry. All API traffic in the accepted run was routed to isolated
  localhost; no live-account authentication or production persistence is certified.
- 18 viewport/theme/language combinations passed: 320/390/1280px, light/dark,
  UK/PL/EN. No horizontal overflow, new command height 44px, visible keyboard focus
  and no browser runtime errors. Temporary QA pages/server were removed.
- Checks: 3013 tests in 294 files, lint 0 errors/0 warnings, production build,
  contracts 180/180, architecture (852 modules, 3513 dependencies), dependency,
  cycle, dead-code, SEO (19 checks) and bundle audits passed. The two existing Zod
  Rollup annotation warnings remain. Initial payload is 1127.51 KiB (3 assets,
  161 JS chunks); no eager scanner/photo/Three chunk was added.
- Physical phone/PWA/WebView, live Telegram, native Mongo/PostgreSQL and external
  security/config certification remain unperformed. D1 does not close automatic
  unsent/new-entry/photo/scanner draft continuity. No agent commit/push/deploy ran.

## Repeat-Use Checkpoint: 2026-12-13

- Regression tests first reproduced four failures after discard: restoring a
  stale prop instead of the canonical receipt, losing the server fingerprint,
  blocking discard on invalid working-product input (open/closed editor), and
  losing the original guard after newer working input arrived during discard.
- Discard now validates only the data its command needs. An unchanged editor
  resets from the normalized canonical entry in that command's receipt and keeps
  its server fingerprint for another save without reopening the view.
- Newer working inputs retain their original comparison baseline instead of
  being silently rebased onto a changed server entry. If that entry no longer
  exists and working inputs are unchanged, the obsolete editor closes.
- Corrected replacement-product nutrition labels to show the existing per-100
  unit basis. Nutrient values, portion calculations and totals did not change.
- Seven regression cases were added. Local Playwright repeated save -> discard
  -> save -> refresh -> apply using the real controller/service/SQLite path and
  synthetic authentication. Between saves the server entry changed from 100g to
  125g; the editor then saved and applied 175g with one food entry and no remaining
  draft. Checked EN/dark/320px, UK/light/390px and PL/dark/1280px: no overflow,
  browser runtime errors or external requests. Temporary QA files/data were removed.
- Verification: 3020 tests in 294 files, lint 0/0, build, contracts 180/180,
  architecture (852 modules, 3514 dependencies), dependency, cycle, dead-code,
  SEO and bundle audits passed. Initial payload stayed 1127.51 KiB (3 assets,
  161 JS chunks); the two existing Zod annotation warnings remain.
- No schema, provider, dependency, production-data or deploy change. Existing
  native-database/device/live acceptance limitations and later continuity goals
  remain open. No agent commit or push was made.
