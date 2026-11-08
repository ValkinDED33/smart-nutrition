# Connected Daily Journey

Date: 2026-11-06. Implemented locally under the owner's continue/finish request.
No commit, push, deployment, production mutation or new dependency was performed.

## Ownership And Scope

The existing personalization plan remains the frontend owner of the personalized
next step. The existing daily context supplies recorded-day data; the existing
backend agent tools own canonical AI reports. Existing notification delivery,
meal operations, route pages and analytics are reused, not replaced with a
second planner, reminder engine, memory store or analytics service.

Specialists: chief/brain, production fixer, AI architect, mobile guardian,
release guardian and knowledge curator. Project knowledge in `.codex` remains
read-only; contract changes and verification are recorded in this ledger.

## Implemented Paths

### Current Day And Browser Hints

- Habit calorie checks use today's entries, never the all-history nutrient sum.
- Meal reminders are eligible only within a short current time window. Opening
  late does not replay breakfast, lunch and motivation as a backlog.
- One relevant notification is selected, with per-account daily limits and a
  cooldown. Gentle support is less frequent than direct/energetic support.
- Only successful system delivery is recorded; unsupported/failed delivery
  does not become a fake successful notification.
- Account/settings cancellation is rechecked after waiting for service-worker
  readiness and immediately before the system notification call. A stale
  pending notification cannot outlive the active UI owner through that wait.
- The durable delivery-suppression preference contains only account id, day,
  hint keys and delivery time, not health notes, onboarding answers or messages.
  It is not a canonical reminder or a cross-device delivery guarantee. Storage
  fallback remains best-effort through the existing client preference API.
- Browser hints do not create server schedules, ask for permissions or send
  Telegram messages. Explicit settings, notification permission, quiet hours,
  visibility and online state are respected. Closed-app delivery still belongs
  to the canonical server/Telegram reminder workflow.
- Calorie/body nudges are suppressed for minors and pregnancy/postpartum/
  breastfeeding contexts. Incomplete meal records are not treated as proven
  calorie failure.
- Notification clicks resolve to an allowed same-origin app screen. External,
  malformed and script destinations fall back to the app; existing windows may
  be reused. Existing service-worker update/cache behavior is unchanged.
- Day rollover refreshes the existing water-day state even when notifications
  are disabled. Day selectors include the current day in their inputs, and
  daily context excludes water explicitly dated to a different day.

### One Useful Next Step

`buildAssistantPersonalizationPlan` now supplies a real next-step id, label,
reason, destination and relevant learning link when given daily context.
The home assistant, food recommendations and weekly body report consume it.

Missing records lead to logging/review before numeric conclusions. A chaotic
schedule can lead to the short photo/review/confirm flow; low-energy preference
can lead to a simple recipe. Recorded protein/water gaps retain useful actions.
Above-target days lead to review or support, not an automatically suggested
compensating meal. A sufficiently recorded steady evening can lead to review
or an idea for tomorrow. New-day context starts from new-day records.

Saved primary friction wins, with a meaningful plural choice used when an old
singular field is unknown. All selected labels and support-style copy remain
available; style modifies the phrasing and notification frequency. No clinical
state or current emotion is inferred from an onboarding answer.

Recommendations no longer reserve the top slots for two decorative context
cards, including the old fixed priority-99 personalization card. The next step
has an actionable reason above the list. Mobile does not hide the reason.
Weekly averages use recorded days, and sparse data does not trigger strong
calorie drift advice. Existing confirmed food-add operations are preserved.

### Destinations That Open The Right Tool

The meal workspace now resolves section, input mode, search suggestion and meal
type from URL context. Explicit photo/search/barcode links open the intended
tool on mobile instead of leaving the overview selected. Protein focus respects
an explicitly requested meal type. Tab changes preserve routing state; an input
mode change updates its target section in the same URL update.
Conflicting stale capture modes cannot override an explicit day/history tab;
both direct capture entry and explicit-tab precedence have functional tests.

Recipe tabs use the URL too. A recipe next step opens actual recipes rather
than the default library. Community and learning are separate views of the
existing route; a learning link opens the requested topic without scrolling
through private conversations or requiring public opt-in.

### Learning And Reports

The learning view no longer presents fabricated fixed percentages as an
infographic. Static curated text is labeled as a practical note, not a freshly
generated AI explanation. Each topic offers an appropriate existing food,
water, progress or assistant destination. Selecting a practice is an intent,
not a claim that the user read/applied/completed it.

The backend AI report calculates food averages per recorded food day and water
averages per recorded water day. It reports the coverage explicitly. Missing
intake is unknown, not zero; a single weight entry does not invent a trend.
The next coaching focus is localized and reads saved friction after sufficient
records, while sparse-data/care checks take precedence. The report receipt
carries a real next destination; no reminder or profile change is auto-created.

### Measurement And Account Boundaries

The existing analytics now receives actual recommendation selection and
confirmed/failed add outcomes, report action selection, learning view selection
and learning action selection. These new events contain only bounded workflow
identifiers/outcomes, not food names, symptom text, memories or onboarding
answers. No production analytics reports were queried and no adoption, return
rate or conversion improvement is claimed.

The memory UI additionally binds reads and mutations to the account that opened
it. An unexpected read receipt is rejected; an expected-owner mismatch on a
mutation returns a safe conflict before changing memory. The expected owner is
only a refusal guard, never an alternative target id. Existing authentication
still determines ownership. HTTP tests exercise a stale A action using a B
session and verify that B's memory remains unchanged.

## Verification

- Targeted pass: 6 test files / 37 tests covering the new report, personalization,
  route resolver, notification policy, memory client and service-worker logic.
- Further targeted pass before the final gate: domain daily-context, existing
  home intelligence, mobile recommendation contracts, theme coverage, page lazy
  boundaries, actual memory HTTP/SQLite, and existing agent contracts.
- Automated logic tests are not a browser, real notification, Telegram or
  database-driver acceptance result. No browser restriction was bypassed.
- Final `npm run quality`: **PASS**, exit 0, on the completed source changes.
  ESLint passed without warnings; TypeScript/Vite build passed; **217 files /
  1379 tests** passed. Production dependencies passed and npm audit reported
  0 vulnerabilities. Cycle/dead-code audits passed; architecture passed for
  722 modules / 2498 dependencies; all 168 contract checks passed.
- Bundle passed for 154 JavaScript chunks, 3 initial assets and 1103.99 KiB
  initial payload; the existing 714.46 KiB lazy Three chunk remains explicitly
  accepted. SEO passed all 19 checks. These budgets are not a real-phone
  performance certification. Existing upstream Zod annotation warnings remain.
- `npm run server:check` passed with 0 failed required checks. The existing
  non-blocking warning is a missing Brevo marketing-list id; no real delivery
  or database connection is implied by that configuration check.
- The initial missing `origin` in a new test fixture was fixed. Legacy source
  contracts for collapsed learning and unconditional capture rendering were
  updated to verify the new explicit views and capture precedence. All checks
  were rerun rather than treating those initial failures as passes.
- `git diff --check` passed. `.env`, dependency manifests/lockfile and `.codex`
  were not changed by this daily-journey work. No staging/commit/push/deploy.

Actual local API smoke also passed through the running application server,
not only service doubles: login 200, canonical memory 200, report receipt with
the correct next route and unknown (not zero) intake, forgetting, disabled
automatic learning, then restoration of the fixture's enabled setting.
The helper validated that both localhost listeners belonged to its own QA
process before using the authorized test-account credentials from local env.

The preview is available at `http://127.0.0.1:5199`. The owner's existing test
login works there against a separate synthetic profile. It is not a production
profile clone. All QA scripts/data remain ignored in `logs/`; no plaintext
authorized-account credential is copied into source, docs or terminal output. Only a normal
password hash is stored in the isolated SQLite user record.

## Release Boundaries

This closes the local daily-journey implementation work described above, not
all production readiness issues. Native Mongo/PostgreSQL, real mobile keyboard,
new-screen visual acceptance, real notifications/PWA update, live provider and
Telegram acceptance remain unverified. The previously blocked browser check
has not been retried through alternate browser/CDP/terminal automation.

Community V1 moderation delivery, monotonic legacy-write shutdown and native
migration/rollback gates remain in its existing ledger. Meal reward integration
and a full cross-module benefit/return funnel remain separate open items from
the broader audit; this change does not hide or relabel them as completed.

Publishing still requires explicit owner action and those release gates.
