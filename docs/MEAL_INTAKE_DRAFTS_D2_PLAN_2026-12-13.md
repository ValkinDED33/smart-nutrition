# New Product Intake Drafts: D2

Status: owner-approved and implemented locally on 2026-12-13. Local acceptance
passed; native database, physical-device and deployed acceptance remain open.

## User Outcome

An authenticated user explicitly saves an unfinished addition of one selected
product, leaves the screen, refreshes or signs in again, then resumes it from the
food workspace. Saving the draft is not logging food. Explicit Add confirms one
canonical intake and consumes only the expected draft atomically.

D1 covers edits of existing entries. This package covers selected-product intake
through the existing ProductCard used by search, favorites/recent products and
barcode results. It does not claim that every unsent input is automatically saved.

## Inspection Findings

- `ProductCard` owns local quantity and view state. Its existing Add action uses
  `addProductIntakeToCloud` and the canonical `/api/meal/product-intake` endpoint.
  A retry keeps the action's idempotency key, but navigation/remount loses inputs.
- `ProductSearch`, `QuickProductShelf` and `BarcodeScanner` already reuse this
  card. They must not receive separate draft stores or separate intake writers.
- `QuickMealComposer` has multiple rows with per-row product/query/quantity;
  photo preparation has its own multi-item and media lifecycle. Those are NOT
  silently included in a single-product deliverable.
- D1 supplies bounded product normalization, owner/revision guards, canonical
  receipts, a compact diary draft entrypoint, and transaction/CAS writers in
  SQLite, MongoDB and PostgreSQL. Reuse those boundaries, not a second runtime.

## Scope And Ownership

- Extend the existing meal JSON with bounded `intakeDrafts`, at most ten pending
  product intents per owner. Use stable draft IDs, not product names/barcodes as
  ownership or uniqueness keys. Never evict another pending intent silently.
- One draft stores a server-bound owner, draft ID, revision, request identity,
  timestamp, selected product, raw quantity text (including empty), meal type and
  the existing source/origin context. Do not retain transient result lists,
  unknown fields, image URLs/data URLs, files or camera frames.
- Reuse the shared product/nutrient/fact contract. Preserve complete bounded
  nutrition, ingredient and allergen data; do not replace it with a shortened
  display projection.
- No new database table/collection, browser persistence key, general draft
  service, queue, dependency, AI provider or parallel product/meal pipeline.
- Keep D1 entry drafts intact. Extend the existing compact diary entrypoint so
  users can distinguish a new addition from an edit, without another page or
  permanently expanded wall of draft cards.

## Backend Contract

1. Add owner-bound save/discard commands to the existing state routes/controller/
   service/repository. Suggested paths: PUT/DELETE
   `/api/meal-intake-drafts/:draftId`. Bind expectedUserId before reading the body.
2. Read, validate and mutate inside the existing meal transaction/snapshot CAS.
   Require a frozen global version, expected draft revision and stable command
   identity. Do not build an unprotected service-level read-modify-write.
3. Preserve both draft kinds and acknowledgements through ordinary whole-meal,
   snapshot, profile, water, fridge and backup/import paths. Old clients cannot
   clear or forge them by omitting or supplying draft fields in legacy payloads.
4. Save/discard advance only the authoritative global version, not intake time,
   calorie totals, food rows or rewards. Drafts remain outside `meal.items`, AI/
   Telegram intake context, reports, analytics, streaks and companion claims.
5. Extend the existing product-intake command with optional draft completion
   context. Applying a restored draft must add the existing canonical product
   intake and remove that expected draft in the same writer transaction/CAS.
   No separate Add-then-Delete request sequence and no whole-state fallback.
6. Bind the intake's stable idempotency identity to the draft completion so a
   timeout, reload or deliberate retry cannot create a second food entry. A
   reused command identity with different content conflicts. Keep canonical
   receipt validation and the bounded acknowledgement policy explicit.
7. Preserve existing library/catalog outcomes. A secondary library/catalog
   failure must not turn a confirmed food save into a retry that logs food twice.
8. Advertise the optional atomic capability only on adapters that implement it.
   Old backends fail recoverably; never reroute a refusal to snapshot replacement.

## User Path

- Keep current Add behavior and portion defaults. Place Save Draft contextually
  in the active ProductCard workflow, not as permanent clutter on every idle
  search result. The user must see confirmed, pending and retryable failure states.
- Resume uses the existing ProductCard controls with saved quantity/meal/source;
  it does not clone a second product editor or silently log food on opening.
- Discard needs only the target/revision, not valid unfinished quantity/product
  input. Keep work visible until confirmed; failure never looks like deletion.
- One pending command per intent; retain stable retry identity/version across
  technical failures. Guard mount owner/epoch and view/input revisions before
  transport and before applying late UI effects.
- Concurrent updates, deleted drafts and account changes must retain newer
  work or show explicit conflict. Do not silently rebase, replace another draft,
  recreate discarded work or reset user input on a late response.
- UK/PL/EN, existing light/dark theme tokens, 44px new targets, visible keyboard
  focus and compact 320/390px layouts. No new eager scanner/photo/Three imports.

## Acceptance

- Real isolated SQLite tests: save/restart/restore/discard/apply, rollback,
  competing writes, frozen retries, reused-identity conflict, ordinary-writer
  preservation, ten-draft limit, owner isolation and no food/reward projection.
- Mongo/PostgreSQL driver contracts and guarded native QA preparation. Do not
  use production connections or claim native acceptance without separate QA DBs.
- HTTP tests: account/401 changes, missing/older/wrong receipts, unsupported
  backend, no replacement fallback and one confirmed entry after retries.
- UI tests: each supported ProductCard placement, remount, failures, duplicate
  clicks, late responses, newer working inputs, saved empty grams/default portion
  semantics, discard-then-save and unrelated pending outbox work.
- Local browser -> real local API -> isolated SQLite: search/favorites/barcode
  result card, explicit save, navigation return/F5/new fixture session, resume,
  apply once and discard, mobile/desktop, all languages and both themes. Do not
  equate a synthetic auth/camera fixture with live login or real camera evidence.
- Full lint/tests/build and existing offline audits, without weakening checks.
  Native DB, phone/PWA/WebView, live Telegram and external security/config
  certification stay separately reported.

## Local Acceptance Evidence: 2026-12-13

- Extended the existing meal draft contract and JSON state with at most ten
  selected-product intents per owner and the existing bounded receipt policy.
  No table, collection, dependency, browser persistence key or second writer.
- PUT/DELETE draft commands and optional completion on product-intake reuse the
  existing transactions/CAS in SQLite, MongoDB and PostgreSQL. Ordinary writers
  preserve both draft kinds. Apply adds one entry and removes the expected draft
  atomically; consumed/reused identities cannot silently create another intake.
- Draft-only commands advance global metadata, not meal intake time or rewards.
  A real local browser run exposed a transport check that incorrectly required
  mealUpdatedAt to advance for save/discard. Four failing regression cases were
  reproduced and fixed; three negative apply-time cases preserve the strict check
  for real intake. Explicit null intake time is valid before the first food entry.
- ProductCard contextual controls are shared by search and barcode result cards
  and the favorites shelf. A single collapsed diary entrypoint distinguishes new
  products from edits. A restored card does not show two duplicate success hints.
  Frozen retries, old-account/relogin guards, newer inputs and discard-then-save
  have regression coverage. Unsupported backends fail without replacement writes.
- A secondary library/catalog failure remains a separate outcome, not a reason
  to retry confirmed food. Response entry/time/origin come from canonical storage.
- Isolated real SQLite and Mongo/PostgreSQL driver contracts passed. The guarded
  native runner now includes D2 competing saves, replay, ordinary-writer
  preservation, restart, atomic apply, changed-body conflict and discard. Guard
  tests passed; the native scenarios were NOT run without dedicated QA databases.
- Local Playwright passed 18 combinations: 320/390/1280px, light/dark, UK/PL/EN.
  Search/barcode result-card fixtures and the real favorites shelf used the real
  API/controller/service/SQLite path with synthetic local authentication. Each
  run saved, navigated away, restored after F5/new fixture session, added once
  despite duplicate clicks, then saved/discarded an empty-quantity intent. Injected
  save/discard failures retained recoverable state. No horizontal overflow,
  browser runtime errors or external requests; new actions were at least 44px and
  keyboard focus was visible. Temporary fixtures, screenshots and QA data removed.
- Full npm run quality passed: lint 0/0, 3268 tests in 297 files, production build,
  bundle (161 JS chunks, 3 initial assets, 1131.79 KiB initial payload), SEO 19,
  dependency/security (0 vulnerabilities), cycle, dead-code, architecture (856
  modules, 3564 dependencies, 0 violations) and contracts 182/182. Two existing
  Zod Rollup annotation warnings remain. ProductCard restore is lazy; no scanner,
  photo or Three vendor was added to the initial route.
- Native Mongo/PostgreSQL, physical phone/PWA/WebView, real camera, live Telegram
  and production configuration remain separately unverified. Synthetic auth is
  not live-account certification. Frontend and backend must deploy together.
- No D2 commit, push or deployment was performed. Earlier D1 work and the isolated
  CI repair commit remain separate; this is not a new green GitHub Actions run.

## Production Acceptance Evidence: 2026-12-14

- The owner pushed `7da10a8392ad889aacd27a0c6c891848983a9ecc`. GitHub Actions
  quality run #5 succeeded:
  https://github.com/ValkinDED33/smart-nutrition/actions/runs/49232122775.
  Vercel reports the matching production deployment READY. No agent commit,
  push or deployment was performed during this acceptance pass.
- Read-only live checks passed 23/23 against the public frontend/backend chain.
  The live audit now expects the actual Markdown H1 and canonical Markdown link
  in llms.txt, while retaining the public-only/backend-truth checks. No discovery
  content, application behavior, security policy or quality gate was relaxed.
- With the owner's explicit permission, one production QA intake was created
  through the real USER-account browser session at 390x900px. Six checks passed:
  real login; draft save without food/intake-time changes; exact 137g restoration
  after F5/session restore; one canonical intake with atomic draft consumption;
  food retained after F5; and removal of only the created food/draft/recent product.
- The initial zero-nutrient QA fixture was correctly rejected by intake validation
  and its draft was removed before correcting the fixture. It created no food.
  The corrected fixture created exactly one temporary food entry. Both browser
  runs cleaned up; no pre-existing food, drafts, templates or library data changed.
- A separate read-only receipt check confirmed one successful QA apply and zero
  remaining QA food, drafts or recent products. Server-awarded XP and bounded
  idempotency receipts were deliberately retained, as approved. No other user
  mutations were attempted; the successful browser run had zero runtime errors.
- Credentials, cookies, browser state and screenshots were not written to tracked
  files. The temporary probe was removed. Production testing used the deployed
  API, never a native-storage test runner or direct database writes.
- Full local npm run quality passed again with exit 0: lint 0/0, 3268 tests in
  297 files, build, contracts 182/182, SEO 19/19, zero vulnerabilities, and bundle,
  dependency, cycle, dead-code and architecture audits. Initial payload stayed
  1131.79 KiB; the two existing Zod annotation warnings remain unchanged.
- This accepts the bounded single-product D2 production journey, not the entire
  product or every placement on a physical device. Separate native Mongo/Postgres
  QA databases, phone/PWA/WebView, real camera and live Telegram acceptance remain
  open. Service workers were blocked in the isolated browser, so PWA cache/update
  behavior is not certified by this run. The explicit deferrals below still apply.

## Explicitly Deferred

- Automatic saving on every keystroke or recovery of never-confirmed inputs.
- Multi-row QuickMealComposer drafts and multi-item photo recognition drafts.
- Raw photo/audio/video upload, retention, object storage or camera-frame restore.
- New AI behavior, provider/model/key changes, purchases or pricing.
- Commit, push, deployment or CI execution without a separate owner command.

Frontend and backend ship together only after approval and applicable acceptance.
Earlier product, personalization, family/partner, community and character goals
remain in `docs/ROADMAP.md`; this package does not replace them.
