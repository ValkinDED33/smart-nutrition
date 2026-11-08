# Data Safety And Private Archive

Date: 2026-11-07. Local implementation, not production certification.
No commits, staging, push, deployment, production database writes or external
email/Telegram/provider delivery. Existing uncommitted work was preserved.

## Scope And Findings

The continuation addresses concrete persistence and account-boundary defects,
not another dashboard, memory store or community implementation.

1. PostgreSQL migrations used pool-level queries for the session advisory lock
   and transaction. Different queries could use different connections.
2. Mongo account deletion removed the user/community first and other owned
   documents afterward. Failure could leave a partial deletion.
3. Destructive account requests did not carry the account selected by the UI.
   A refreshed/replaced cookie session could therefore act on another account.
4. Account export omitted shared community entities. Export also wrote its
   downloaded snapshot into the local state cache unnecessarily.
5. Legacy archive UI omitted contacts, comments and reports, and its fallback
   read lacked a checked owner receipt.

## Implemented

### Database Ownership

- PostgreSQL startup checks out one client for the advisory lock, migration
  bootstrap, each transaction, checksum/version writes and unlock. Bootstrap
  runs under the lock. Failed clients are discarded and initialization failure
  closes the pool. Frozen migration SQL/checksums were not rewritten.
- Mongo deletion now uses one existing majority community transaction for the
  canonical user, sessions, profile/state/meal data, memory, reset/verification
  tokens, assistant history/usage, owned catalog products and their versions,
  login attempts, community cleanup and sent-message redaction. Operations in
  that transaction are sequential, not concurrent Promise.all calls.
- SQLite user deletion and login-attempt cleanup share BEGIN IMMEDIATE with
  existing cascades/redaction. PostgreSQL uses one deletion CTE for user and
  email-keyed attempt cleanup. Failure no longer means sessions were revoked
  independently before canonical deletion.
- The audit records account_deletion_requested before an attempt, not a false
  account_deleted event when storage refuses it. Mongo startup closes its
  connection if indexes, repositories or backfill initialization fail.

### Account Identity And Recovery

- New DELETE /api/account/:expectedUserId and
  POST /api/auth/logout-all/:expectedUserId refuse a different authenticated
  owner. These paths fail closed on older backends, with no destructive fallback.
  Legacy unscoped paths also require a matching expectedUserId query guard;
  old clients without that guard cannot perform the destructive action.
- Successful deletion/revocation invalidates server-side identity/sessions but
  does not send cookie-clearing headers that could erase a newer account's
  cookie after an in-flight account switch. The active client clears its local
  session only while its operation remains active.
- Account UI is keyed by userId/role. Reads and destructive requests carry the
  expected owner and abort on unmount; old completion cannot reset the new
  account's UI or download its private data.
- Exports, backup lists and backup downloads use no-store, owner guards and
  checked owner receipts. Backup file IDs are checked too. Export does not
  hydrate its downloaded snapshot into the current application state.
- Failed backup lists are not accepted as empty successful payloads. The
  operational backup list has a refresh action. Its wording identifies profile
  and diary copies and excludes assistant memory/new community conversations;
  it is not advertised as a complete database backup.

### Export And Archive

- Account export includes the user's public community profile, member-only
  conversations/messages, their own reports and private pinned legacy archive,
  alongside the existing snapshot and canonical assistant memory.
- It excludes other reporters' complaints, internal moderation notes, other
  users' read cursors/block choices and unreported conversations. Moderator
  privileges do not turn personal export into a private-chat browser.
- Community export reads are consistent within their own database transaction.
  This does not promise a single point-in-time snapshot across every domain.
- More than 10,000 rows in a community export collection is an explicit
  ACCOUNT_EXPORT_UNAVAILABLE failure, not a silently truncated successful file.
  Chunked export for larger histories remains open; this bound is not claimed
  as unlimited export support.
- Legacy data is pinned privately on upgrade even with discovery/messaging off.
  It stays immutable, is never auto-published and is readable through the same
  protected archive endpoint independently of the public feature flag.
- Archive responses are owner-bound. The client no longer falls back to the
  unscoped personal-state API. The UI provides category filtering, incremental
  display and full legacy JSON download; contacts, comments and reports are no
  longer invisible. Old online statuses are not rendered as live presence.

## Prepared Native Acceptance

The owner confirmed that separate test databases are unavailable and requested
prepared checks while other fixes continue. No production database was used as
a substitute. PostgreSQL/Mongo native acceptance is **not passed**.

Entry point: npm run test:storage:native, or:

```powershell
node --env-file=.env.native-qa server/scripts/test-native-storage.mjs
```

The separate .env.native-qa is ignored. It must contain only isolated test
configuration supplied later, not copied production connections:

| Variable | Required Value |
| --- | --- |
| SN_NATIVE_QA_PROVIDER | postgres or mongodb |
| SN_NATIVE_QA_DATABASE | smart_nutrition_qa_ followed by 8-48 lowercase letters/digits/underscores |
| SN_NATIVE_QA_CONFIRM_DATABASE | Exact same database name |
| SN_NATIVE_QA_POSTGRES_URL | Dedicated PostgreSQL connection whose database path matches that name |
| SN_NATIVE_QA_MONGO_URI | Dedicated replica-set/mongos URI whose parsed database matches that name |

The runner does not load the normal production .env automatically. It refuses
missing confirmation, known production connection strings, mismatched/ambiguous
database selection and non-primary Mongo reads. Preflight requires the connected
PostgreSQL database/public schema to match, or Mongo transaction support, and
refuses nonempty databases without its QA marker. It never drops a database.

Prepared checks cover concurrent startup on two independent storage connections,
legacy memory import, 12 concurrent memory updates, stale revision refusal,
forgetting, consent/message delivery, idempotency, failed-transaction rollback,
moderation, export, restart, feature-off behavior and deletion races/redaction.
Cleanup targets only generated fixture user IDs and its verified temporary
directory. Cleanup failure also fails the run. These are two connections in one
process, not a claim of independent-process or device acceptance.

The no-configuration CLI refusal was executed: exit 1, QA_PROVIDER_REQUIRED,
before any native connection. Guard tests are not native database acceptance.

## Local Evidence

- Final data-safety quality gate: npm run quality exited 0, 221 test files /
  1420 tests, all audits passed and no lint warnings. npm run server:check
  reported zero mandatory failures; the existing optional Brevo marketing-list
  warning remains. Configuration checks do not prove real delivery.
- Temporary real SQLite/service/HTTP tests: guarded account deletion and mass
  logout, stale-owner refusal, no cookie-clearing side effect, private export,
  archive behavior, canonical ownership and relational rollback/redaction.
- Driver doubles: pinned PG migration client, failed-DDL rollback/unlock,
  failed unlock discards the client, full Mongo cleanup in one session and
  rollback after a later cleanup failure. Not native database tests.
- HTTP client tests: stable expected owner through cookie refresh, rejected
  foreign/malformed receipts, aborted operations, no unsafe old-backend fallback
  and export without cache hydration.
- Archive model tests cover all six record categories, malformed input, no
  mutation of old data and no invented live presence.
- The ordinary isolated server/index.mjs preview passed the real HTTP chain
  with the authorized test login and temporary synthetic participants: report,
  scoped evidence/review, private export, backup list/download receipt, archive
  owner checks, changed-owner refusal, synthetic deletion, peer text retention,
  sender redaction and account-scoped session revocation. Only the synthetic
  participants were deleted; their temporary moderator role was restored.

The preview uses a fresh temporary SQLite and a synthetic profile, not a clone
of production user data. Real credentials stay only in ignored env/managed
storage and are not copied into this document, source or test fixtures.

## Open Gates

- Native PostgreSQL/Mongo acceptance on actual isolated instances, including
  physical database backup/restore and multi-process/device races.
- Browser/mobile/real-keyboard acceptance of the updated account/archive UI.
  The prior browser navigation restriction was not bypassed with other tools.
- Physical legacy-file/backups retention and erasure policy. Database deletion
  is atomic; filesystem backup cleanup cannot be part of that DB transaction.
- Large-history chunked exports, whole-product rewards, live Telegram/partner
  acceptance and real adoption/return metrics remain open work. The subsequent
  local fridge/readings/navigation package is documented separately in
  PRODUCT_CONNECTIONS_IMPLEMENTATION_2026-11-07.md; it is not live acceptance.
- Owner-controlled publication and production frontend/backend/cache acceptance.
  The local preview does not certify the deployed product.
