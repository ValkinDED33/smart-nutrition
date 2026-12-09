# F2: Supplement Safety

Date: 2026-11-17. Status: approved package implemented and verified locally. Not deployed.

## Approved Scope And Root Cause

The former profile supplement module generated ten recommendations without an accepted prescription/plan input. Diary contents, time of day and pregnancy context could change suggested timing/confidence; its action created a real recurring reminder. A disclaimer did not prevent this behavior. Tests explicitly required that recommendation set and a hardcoded Ukrainian presentation.

The user approved removing automatic supplement/timing advice and reminder creation from generated schedules, keeping a compact explanation and access to the existing organizer, preserving user reminders/Telegram, and fixing UK/PL/EN and mobile presentation. F1 onboarding continuity remains a separate, unapproved implementation package.

## Implementation

- Replaced `SupplementRecommendationCard.tsx` with a localized, unframed explanation inside the existing organizer entry. It does not read diary, water, age, gender, pregnancy or other profile state; it has no API, reducer, timer or storage dependency.
- Removed unsupported supplement/timing suggestions, confidence badges, claims of no critical interactions, speculative examples of notifications/chat surfaces, and generated schedule creation.
- Deleted the now-unused `supplementRecommendationModel.ts`. Its former six model tests were replaced by safety-boundary and rendered-UI coverage, rather than leaving an unused unsafe generator behind.
- Reused `ReminderCenterEntryCard` through its ordinary React children slot. Profile has one organizer entry and one `/reminders` CTA, not a separate supplement scheduling path or a second adjacent organizer button.
- The explanation distinguishes stored reminders from verified prescriptions/interactions. It does not claim that an existing reminder is clinician-approved.
- UK/PL/EN follow `appLanguage`. Removed the forced Ukrainian presentation and corrected the related organizer entry's Polish/Ukrainian copy. No English/Ukrainian generated recommendation text remains mixed into another selected language in this block.
- Tightened the entry's heading/padding, removed decorative chips/background and the redundant helper paragraph, and kept the existing design tokens. The CTA is a real router link with a minimum 44px height, wrapping label and bounded width.

## Files

- `src/features/profile/SupplementRecommendationCard.tsx`: non-prescriptive localized explanation; existing default component interface retained.
- `src/features/profile/ReminderCenterEntryCard.tsx`: compose the explanation with the existing entry, compact layout and localized CTA.
- `src/pages/ProfilePage.tsx`: place the explanation inside the single existing organizer entry. Previous account-name/admin changes are preserved.
- Deleted `src/features/profile/supplementRecommendationModel.ts` and `supplementRecommendationModel.test.ts`.
- `src/features/profile/SupplementRecommendationCard.contract.test.ts`: guard against retaining the generator, reminder mutations, inferred prescriptions or duplicate organizer entry.
- New `src/features/profile/SupplementRecommendationCard.test.tsx`: nine rendered integration cases across UK/PL/EN and light/dark, minimum control height, single destination, keyboard focus, navigation and no network/mutation access.
- `src/pages/ProfilePage.contract.test.ts` and `src/features/profile/featureWarehouseContract.test.ts`: preserve canonical composition expectations.
- This report.

## Verification

| Check | Result |
| --- | --- |
| Focused tests | PASS: 31 tests in 4 files |
| `npm test` | PASS: 1767 tests in 247 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS: TypeScript and production bundle |
| `npm run audit:bundle` | PASS: 158 JS chunks, 3 initial assets, 1115.88 KiB initial payload; unchanged initial size from Phase 1C |
| `npm run audit:contracts` | PASS: 177 checks |
| `npm run audit:architecture` | PASS: 781 modules, 2886 dependencies |
| `npm run audit:cycles` | PASS: no cycles |
| `npm run audit:dead` | PASS |
| `npm run audit:deps` | PASS |
| `npm run audit:security` | PASS: 0 reported production vulnerabilities |
| `npm run audit:seo` | PASS: 19 checks |
| `git diff --check` | PASS |

Logs: `logs/f2-*.log`. Search of production source found no remaining references to the retired supplement builder/context/primary-selection exports. The existing accepted large lazy Three.js chunk was not changed; no eager dependency or new product module was added.

## Browser Evidence

Used the already-running isolated preview at `http://127.0.0.1:5229/profile#security`, separate QA SQLite data and synthetic account. External AI, mail and Telegram were disabled. Production credentials, data, environment and accounts were not used or changed.

- 39 viewport/theme/language measurements: UK light, PL dark and EN light at 320/360/390/600/768/1024/1199/1200/1440; opposite theme for each language at 320/390/768/1440.
- The entry, explanation and CTA were rendered. No document overflow or clipped paragraph/heading/link text was measured. The CTA measured 44px high; the combined entry at 390px was approximately 369px high in all six tested language/theme combinations.
- Enter on the organizer link opened the existing `/reminders` route.
- Through the existing organizer UI, a synthetic task was saved and restored after a full reload, with its 09:00 daily schedule intact. The task exists only in disposable local QA data. No supplement schedule was created by the replacement block.
- Saved screenshots were visually inspected: `logs/f2-safety-final-uk-390.jpg`, `logs/f2-safety-pl-dark-1440.jpg`, `logs/f2-safety-en-dark-768.jpg`. Measurements and scenario results: `logs/f2-browser-evidence.json`.
- Temporary viewport override was reset after testing.

## Unchanged And Limits

No changes to reminder APIs/services/storage, parsers, delivery scheduler, Telegram, AI providers/prompts/tools, auth, profile persistence, DB schema or dependencies. No existing user reminders were deleted, rescheduled, paused or reclassified as medically approved. There is no migration, so previously created reminders remain user-owned and unverified; the explanation makes that boundary explicit.

This package closes the audited automatic profile supplement generator, not all medical/wellness safety across the product. Live Telegram delivery, native Android/iOS/WebView, camera, PWA recovery and production databases were not exercised here. Lighthouse was not rerun. F1 unfinished onboarding persistence is still open.

Knowledge-layer drift: `.codex/PROJECT_MEMORY.md` previously records the supplement generator's reminder upsert integration as a milestone. This profile generator has now been retired; canonical reminder creation/upsert elsewhere remains intact. `.codex` is read-only in this environment, so this report records the updated state without rewriting those files or accepted architecture decisions.

No commit, push or deployment. Stop at the approved F2 boundary.
