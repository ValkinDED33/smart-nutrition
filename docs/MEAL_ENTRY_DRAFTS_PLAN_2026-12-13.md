# Meal Entry Draft Continuity: D1

Status: approved by owner. Implementation in progress; not release-accepted.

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
