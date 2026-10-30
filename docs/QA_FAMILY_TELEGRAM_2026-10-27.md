# Family and Telegram QA: 2026-10-27

Scope: women's health, partner invitations/access, Telegram connection, and their mobile entrypoints. Changes are local; nothing was committed, pushed, or deployed.

Specialist guidance: smart-nutrition-chief/brain for canonical contracts, production-auditor/fixer for persistence and access failures, mobile-guardian for compact entrypoints, release-guardian for validation. Knowledge changes are recorded here because the local `.codex` knowledge layer is read-only.

## Findings Fixed

- SQLite did not restore women's health, partner permissions, personal details, health measurements, or subscription context from normalized profile rows. Added persisted profile context and a backfill from existing snapshots. Tested opening an old-schema database, reopening it, retaining pregnancy data, and honoring revoked access.
- A failed second profile write consumed a partner invite permanently. Acceptance now reserves it for its recipient, supports retries and older partially accepted invites, and confirms persisted profile data before success.
- Partner reads trusted the recipient's link alone. Reads now require an active pregnancy permission on both profiles.
- Partner connection updates did not hydrate the current frontend profile after login, email verification, QR acceptance, or manual acceptance. Confirmed profile data and its cloud version now update the existing store/cache.
- Login and email verification silently swallowed invite failures while the public-route guard redirected users away. Both now resume the dedicated invitation screen; only that screen accepts the invite, hydrates confirmed data, and exposes retry or continuing without connection. Pending codes are validated before navigation.
- Email verification could stall when Strict Mode or a language-context update cancelled its effect. The page reuses the in-flight one-time request, keeps processing stable through session/language changes, and clears the redirect timer on unmount. Its public-route wrapper no longer interrupts verification after credentials are set.
- Added partner disconnection to the existing service, route, API client, and family UI. Either participant can revoke access. A partial disconnect immediately closes reads and remains retryable.
- Email failure discarded a successfully created manual invite. The code/link now remain available with an honest delivery warning.
- Clipboard and QR failures could produce false success or unhandled rejections. Clipboard errors are visible and QR generation failure leaves the manual link usable.
- Impossible calendar dates were silently rolled forward. Date inputs now reject them; missing gestational values remain missing.
- Pregnancy displayed planning-only fertility cards. Those cards now belong to planning mode. Partner-only viewers no longer get shortcuts to unavailable owner sections.
- Telegram status errors looked like a disconnected account with no recovery. Added unknown/error state, retry, refresh on return to the app, and protection against overlapping/stale polling results.
- Telegram disconnect could claim success without a saved unlink. Backend and frontend now require confirmation. Group chats cannot bind a personal account.
- Telegram links were replayable and could silently move a binding between private chats/accounts. Newly issued random links persist only their SHA-256 hash in the existing user record. MongoDB, PostgreSQL, and SQLite consume it with a conditional atomic binding update; creating a newer link or disconnecting invalidates older links. Existing bindings are never silently displaced.
- Bot `/disconnect` storage methods return the pre-disconnect user for auditing. The bot now re-reads the user before reporting success instead of treating that old record as proof of failure or success.
- The shared assistant summary occupied excessive mobile height. Details, metrics, and tool labels now use the existing disclosure. Telegram hash navigation scrolls after the lazy card mounts.
- Production dependency audit found DOMPurify and Zod advisories. Updated only those packages and their lock entries. The production audit subsequently reported zero vulnerabilities.

## Verification

- Final `npm run quality` passed: lint, build, bundle, SEO, 205 test files / 1232 tests, dependencies, production security (0 vulnerabilities), cycles, dead code, architecture (688 modules / 2342 dependencies), and 168 contract checks. Build emits two non-failing annotation warnings from the updated Zod package.
- Regression tests include partial connection/disconnection, wrong-recipient reuse, reciprocal permission checks, cloud version conflicts, incomplete save responses, real SQLite persistence/migration/reopen, date validation, and Telegram failure handling.
- Local browser fixtures exercised pregnancy and partner views at 320/390 px without horizontal page overflow. The collapsed assistant measured approximately 92 px at 320 px. Section navigation and Telegram status retry were exercised.
- A separate Strict Mode browser fixture verified exactly one email-verification request despite session/language changes, continuation to the invitation error screen, an actual retry request, and exit to the dashboard. The invitation controls fit at 320/390 px. All API responses in this fixture were synthetic; no real email, account, or sharing changes were made.
- Telegram service tests use a real temporary SQLite database and the real auth-repository adapter. They cover reopening storage before accepting a link, invalidating an older link, one-time acceptance, replay rejection, rejecting replacement chats or an occupied chat, web disconnect, bot disconnect, failed-unlink feedback, and invalidating pending links after either disconnect path.
- The supplied test account successfully signed in on production and restored its session. Women's/family access and the Telegram profile entrypoint were inspected at mobile widths. Telegram currently reports disconnected for this test account.
- Public production audit: 23 checks passed. Production configuration check: zero failed required checks; optional marketing contact sync is not configured.
- New frontend/backend contracts must be released together. Local fixtures are disposable QA scaffolding and are removed before handoff.

## Remaining Verification

- Actual Telegram /start binding and message/reminder delivery in a real private chat have not been verified. No real Telegram account was linked or unlinked during this audit.
- Local sign-in through the production API proxy was rejected. Authenticated browser inspection used the production website; changed local components were checked with explicitly synthetic QA profiles.
- The live product still runs the previously deployed code. New partner disconnection and the local storage/UI fixes require deployment before production verification.
- Previously issued unused Telegram links have no persisted one-time hash and must be recreated after release. Existing connected accounts remain connected. PostgreSQL adds a new tracked migration; MongoDB uses a field on the existing user document, and SQLite adds a nullable column. No production database migration or live binding was executed here.
- Partner invite lookup still scans account profiles. Indexing invite hashes is a separate scaling task; this change does not claim to solve it.
- The installed production configuration uses MongoDB. SQLite migration tests prove the supported SQLite path, not a migration of the live MongoDB database.
- MongoDB/PostgreSQL connection predicates were reviewed, but their new atomic binding operations have not been exercised against live database instances. A deployed private-chat smoke check remains a release requirement, not a claimed pass.

Advisories: [DOMPurify](https://github.com/advisories/GHSA-cg2g-xh64-v4q7), [Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5).
