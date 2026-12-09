# F1: Onboarding Continuity Plan

Date: 2026-11-17. Status: explicitly approved and implemented locally. Verification and remaining limits: [F1 implementation report](F1_ONBOARDING_CONTINUITY_2026-11-17.md). The observations below describe the pre-implementation baseline.

## Confirmed Problem

- `OnboardingPage.tsx` writes unfinished answers through `writePreAuthOnboardingDraft`.
- `onboardingDraft.ts` uses the single `smart-nutrition.pre-auth-onboarding` runtime key. It has no account owner.
- `clientPersistence.ts` persists only allowlisted preferences. The questionnaire key stays in a memory Map and is lost on reload. Adding personal/family/health answers to that browser-storage allowlist is not the proposed fix.
- `AssistantOnboardingProfile` contains finalized personalization and `completedAt`, not a separately persisted incomplete questionnaire. Putting draft answers directly in those finalized fields would expose unfinished answers to personalization consumers.
- Current profile save APIs and conflict recovery already exist. Draft continuity should use them, not a new endpoint, table, account store or sync engine.
- `pushRemoteProfileState` does not currently pass an explicit expected account owner. Draft saving needs owner/late-response safeguards before increasing the number of background saves.
- `OnboardingPage` currently initializes the personality preset as `supportive`; restoring continuity must preserve the actual selected preset too, not only names and measurements.

Current baseline: 39 targeted tests in four files pass (`logs/f1-scope-baseline.log`). They test memory-level draft round trips and existing flow/cloud contracts, not durable unfinished-answer restoration across a fresh page session.

## Proposed Package

### 1. Private Draft In The Existing Profile

Add an optional, bounded, normalized `onboardingDraft` field to the canonical profile JSON. Keep answers and the last valid questionnaire step there, separate from finalized user/profile fields and `assistant.onboarding.completedAt`.

Use existing profile state persistence, version checks and backend account identity. Old profiles without this optional field remain valid; no separate table or data migration is planned. Validate allowed fields, strings, numeric ranges, dates and step IDs on the actual save boundary. Storage adapters must preserve the field consistently; change adapter code only where necessary, and verify all three contracts.

The draft is private account data. It must not enter assistant memory, AI/Telegram context, reports, nutrition targets, partner-shared data or notifications as a confirmed answer before explicit completion. No draft-backed rename of the public account or assistant, reward, cosmetic purchase or other side effect.

### 2. Save And Restore Without A Parallel Sync System

Connect the existing onboarding draft owner to the existing `useProfileCloudAction` / profile cloud-save path. Keep at most one draft write in flight for the current account; merge newer edits into the next pending write. No arbitrary timeout, polling loop, unload-only send, new global store or second retry engine.

Show localized saving/saved/failed states based on the latest edited revision, not an older successful response. Offer retry on failure. Correctly entered answers should restore after a confirmed save and F5, route navigation, logout/relogin or another authenticated session. Transient invalid/empty numeric input must not be converted into a falsely confirmed answer; never silently replace it with a default and label it saved.

Normal step transitions remain possible within the same draft owner. Completion must wait for or supersede pending draft writes deterministically. Closing/reloading before server acknowledgement cannot promise durability: warn about unsaved edits, and do not display Saved. This package does not introduce persistent offline storage of sensitive answers.

### 3. Owner, Conflict And Completion Safety

Bind the component state, pending queue, requests and accepted responses to the authenticated user. Validate the expected owner at the existing backend boundary and before updating client state/cache. Cancel or ignore old work on account change; never import the old unowned runtime draft into a different account silently.

Use existing version-conflict recovery and replay only the intended edited draft fields on fresh profile state. Preserve unrelated saved women-health/family data. Two writes must not silently drop different questionnaire answers.

Draft writes never set `completedAt`. Preserve the existing explicit Finish and Later choice semantics; do not turn ordinary Continue into completion or redesign the skip flow in this package. A successful explicit completion clears the draft in the same confirmed profile save. A failed completion retains it. An older pending save must not resurrect a draft after completion, including completion in another tab/session.

Before authentication, personal answers remain temporary, with no new localStorage/sessionStorage/IndexedDB persistence. On logout/account change, clear only the prior account's runtime draft state; the server-confirmed draft stays with its owner. Language/theme preferences retain their existing storage behavior.

### 4. Narrow Implementation Boundaries

- `src/domain/profile/types.ts`, existing profile defaults/normalization in `src/features/profile/model/store.ts` and the relevant backend profile validation/default owner: optional draft shape, not a second profile domain.
- `src/features/onboarding/model/onboardingDraft.ts`, `src/pages/OnboardingPage.tsx`, onboarding step props/copy and Choice/Finish integration: restoration, revision/owner-bound saving and finalization. Reuse existing forms/routes; no visual redesign of all steps.
- `src/features/profile/useProfileCloudAction.ts`, `profileCloudSync.ts`, existing auth client/backend boundaries only as required for owner, response and conflict protection. Preserve existing callers and public shapes through compatible extensions.
- SQLite/Mongo/PostgreSQL normalization/contracts only where the optional field requires it. No production database access for testing.
- Targeted regression tests and a local verification report. No changes to AI models/providers/prompts, reminders/Telegram delivery, food/scanner, rewards, partner permissions, security headers or dependencies. Keep completed Phase 1 and F2 work intact.

## Acceptance

1. Name, assistant identity/personality, goals, frictions, support styles/notes and supported female/family questionnaire answers survive F5 after a confirmed save, before Finish.
2. Returning users resume with their own saved answers and the existing choice entry, not repeated language setup. A valid saved step can be offered for continuation without bypassing the choice.
3. No completion, profile rename, target recalculation or assistant-memory side effect from draft saving alone.
4. USER A -> logout -> USER B, delayed requests/responses and a different-account retry do not expose or overwrite another account's draft/state/cache.
5. Rapid edits, two in-flight intentions, version conflicts, outages, retry and completion during a pending save are deterministic and do not resurrect stale answers.
6. Missing/invalid legacy draft fields normalize safely, without modifying existing completed profiles or unrelated family data.
7. No personal answers written into browser durable storage; before-unload handling never claims a pending request is confirmed.
8. UI checked in UK/PL/EN, light/dark and mobile/desktop, with loading/error/retry states and accessible input/status labels.
9. Run targeted tests, `npm test`, lint, build, bundle, contract, architecture, cycle, dead-code, dependency, security and SEO audits. Exercise the isolated local SQLite flow in the browser, including F5/relogin and separate-account isolation. Prepare/execute Mongo/PostgreSQL contract coverage; native database tests remain explicitly unverified if dedicated disposable connections are unavailable.

## Stop Conditions

Ask before a separate draft storage service/table/endpoint, browser persistence of sensitive answers, a change to Later semantics, a broader auth rewrite or new product modules. No commit, push or deployment. No production account/data/environment changes. This is an F1 proposal, not a release-readiness verdict.
