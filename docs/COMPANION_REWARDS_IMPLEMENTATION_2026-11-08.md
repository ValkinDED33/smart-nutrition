# Canonical Companion Rewards

Date: 2026-11-08. Owner explicitly approved server-owned rewards, duplicate
protection, server-validated cosmetic purchases, preservation of existing
progress/looks and SQLite plus Mongo/PostgreSQL contract tests. No new product
modules, commits, push or deployment. Local implementation and automated/HTTP
verification are COMPLETE; native database and device acceptance remain OPEN.

## Findings

- The browser calculates XP, coins, purchases and equipment, then submits the
  complete companion state. The backend validates object shape but not the
  reward source, price or ownership. A saved arbitrary balance is not proof
  of a legitimate reward.
- meal_added exists in the reward table but is not integrated with canonical
  food writes. Adding a second client reward call would not solve ownership,
  retry, concurrent-device or snapshot-restore problems.
- CompanionProgressCard derives trust/context labels and onboarding advice
  from cosmetic level/achievement count, not canonical memory/completion.
  That UI must not imply that cosmetics unlock assistant intelligence.

## Implementation Contract

1. Migrate the existing companion state into one canonical private progress
   record per user, on first use in an atomic transaction. Old snapshot fields
   become immutable import sources, not a second writable balance.
2. Preserve existing normalized balances, inventory and equipped appearance.
   Record eligible historical claims as imported, without regranting them.
   Import and receipts commit together or neither commits.
3. Derive rewards only from saved canonical user/profile/meal/water/session
   records. Registration, onboarding and profile completion are once-only;
   ordinary meal/water/weight/login/completed-goal rewards are once per recorded
   calendar day, with an additional maximum of two rewarded recorded days per
   UTC issue day and event kind (local-day boundary allowance). Stable source
   ID hashes prevent moving an old meal to another date from earning again.
   All observed excess/future sources are marked seen, not deferred money.
   Skipped motivation tasks are not completed goals. Existing per-reward XP/coin
   amounts are unchanged. No incentives for splitting or overlogging quantities.
4. Keep private unique receipts outside the growing public app snapshot.
   Reward reconciliation is atomic with its receipts, and recoverable after
   a confirmed primary action. A reward outage must not invent success or
   reverse an already confirmed food/water/profile save.
5. The backend owns catalog prices, availability, slots and ownership. Purchase
   and equip run inside the same canonical user transaction, with idempotent
   owned-item behavior and no unsafe fallback to legacy whole-state writes.
6. Protect full snapshots, narrow writes, restores, exports, deletion, role/ban
   changes and stale-owner responses. Use one real worker/progress system;
   cosmetics never create separate AI memory, actions or intelligence.
7. Wire canonical receipts into existing frontend flows and all assistant/
   Telegram food paths. Show actual saved progress and an actionable next step,
   not simulated trust or claims of an automatically awarded unsaved action.

## Current Checkpoint

- [x] Inspect existing reward, shop, persistence and user-facing flows.
- [x] Owner approval obtained.
- [x] Server policy metadata mirrors existing catalog/rewards/achievements.
- [x] Production SQLite/PostgreSQL/Mongo adapters, projections, deletion and
  scoped owner-bound reconcile/appearance APIs. Retired whole-state PUT fails
  explicitly; snapshots and profile input cannot grant coins or paid ownership.
- [x] Browser purchases/rewards now consume canonical receipts. Primary meal,
  water and profile writes hydrate confirmed progress; shop/progress reads can
  retry reconciliation. Late/foreign/older receipts are refused, and no reward
  operation clears unrelated pending changes. Canonical Redux balances cannot
  be changed by legacy local reward/purchase actions.
- [x] Removed XP-derived trust/context labels. The next action uses canonical
  onboarding completion plus existing personalized daily context, with real
  navigation to the action and memory. Shop and onboarding use canonical
  appearance actions, not ownership implied by an edited profile.
- [x] Actual temporary SQLite service tests cover food reward integration,
  malicious snapshots, restart, deletion and recoverable receipt failure.
  Independent worker connections verify one reward and one debit for a competing
  purchase. This exposed/fixed SQLite startup lock waiting before schema writes.
- [x] PG/Mongo driver contracts verify pinned lock/session, atomic receipts,
  rollback/failure and no fallback. Cross-provider private exports use one
  consistent snapshot. SQLite-to-Postgres CLI transfers balances, appearance and
  full receipt keys together, permits exact replay and refuses active-target
  overwrite or an email matched to a different stable user ID. It is not an HTTP
  balance setter. The transfer must run with source/target user traffic stopped;
  no global whole-account migration transaction is claimed.
- [x] Extended guarded native QA runner for legacy import, concurrent reward,
  concurrent paid selection, restart and deletion race. Prepared, NOT executed:
  no separate native databases were provided.
- [x] Full quality/config gates and isolated HTTP smoke passed on final code.

SQLite BEGIN IMMEDIATE and pinned PostgreSQL transactions use canonical user
locks. Mongo requires snapshot/majority transactions and writes the canonical
user to conflict with concurrent deletion. No transactionless reward fallback.

## Final Verification

- `npm run quality`: passed. 230 files / 1484 tests, 174 contract checks,
  dependency/security/dead-code/cycle/architecture/SEO/bundle audits passed.
  Production dependency audit: 0 vulnerabilities. Log:
  `logs/quality-companion-2026-11-08-accepted.log`.
- `npm run server:check`: 0 failed required checks. Existing optional warning:
  Brevo marketing list ID absent. Configuration success is NOT delivery proof.
- `git diff --check`: passed. No staging, commit, push or deployment performed.
- Actual local HTTP smoke with the authorized QA login plus disposable
  synthetic account confirmed legacy balance import, two competing purchases
  debiting once, automatic confirmed meal reward, duplicate suppression,
  rejected client prices/XP/balance injection, owner mismatch refusal, restored
  appearance/balance after relogin, private account export with receipts and
  deletion cascade. No production data or external provider calls were used.
- Repeated the existing community/moderation HTTP smoke on the updated backend:
  scoped reports, competing decisions, export/backups/archive, session revocation
  and peer redaction/retention still passed.
- Preview: `http://127.0.0.1:5199/assistant/shop`, API 4399. Isolated SQLite;
  AI/mail/Telegram/food lookup providers are disabled. Current helper process at
  verification: PID 5764. Do not assume that PID remains owned after a restart.
- Bundle: 155 chunks, 3 initial assets / 1104.49 KiB. Existing lazy Three core
  remains 714.46 KiB and outside the initial route. No new heavy dependency.

The initial gate correctly failed an outdated localized-copy assertion after
the false XP-derived trust claims were removed. The assertion was updated to
real memory/profile entrypoints; two additional contract checks prevent the
return of simulated trust and client-authored balance writers. The final full
gate was rerun and passed, not inferred from the earlier partial run.

## Knowledge Contract

This implements the owner-approved migration of companion authority, not a
second progress system: the legacy snapshot is immutable migration input,
private canonical progress/receipts own money and appearance, and public
snapshots/Redux are projections or caches. `.codex` remains read-only; this
ledger records the accepted contract without altering the local knowledge files.

## Unchanged Acceptance Limits

No separate native Mongo replica set/PostgreSQL instances are available. Driver
contracts are not native acceptance; production databases will not be used.
The prior browser restriction remains binding, including no terminal-browser
bypass. No new browser/mobile visual acceptance was performed. Real mobile,
keyboard, Telegram, scanner and PWA acceptance and actual adoption metrics remain
separate gates. The earlier 1439-test result belongs to the connections package;
the current rewards package's final automated gate is the 1484-test result above.
