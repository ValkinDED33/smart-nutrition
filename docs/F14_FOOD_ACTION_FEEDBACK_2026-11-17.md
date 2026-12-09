# F14: Recent Products And Meal Feedback

Date: 2026-11-17. Locally implemented after verified F7, under the user's authorization to continue through the existing findings without re-approving every completed package. No commit, push, deployment, production account/data/env changes or new dependencies.

## Root Cause

`FoodCommandCenter.chooseProduct` starts the existing recent-product preference save, not a meal-add operation. Its catch previously set the same `actionError(copy.saveFailed)` as actual product intake. Users could therefore see "Could not save food" before even choosing a quantity or adding a meal. A delayed preference rejection could also appear after a confirmed intake success.

## Changes

- Separate localized recent-list warning from the actual meal/voice action error. Failed preference persistence never claims the meal-add action failed or succeeded.
- A visible Retry action retries only the existing recent preference operation, using the current rendered meal state. It preserves the selected product and explicit quantity; it does not create a meal. Busy state and a minimum 44px, wrapping action remain usable on narrow screens.
- A local attempt revision ignores old recent-list errors after another selection, unmount or confirmed product intake. Confirmed intake clears obsolete recent warnings; actual intake errors still appear independently.
- Intake's existing backend-confirmed `outcomes.mealAdded` remains mandatory. A local in-flight guard prevents duplicate immediate submissions, and product selection is disabled while intake is pending. Existing idempotency payload, quantities, units, nutrition calculations and cloud operations are unchanged.
- Old success feedback clears when a new selection/add attempt begins, so it is not shown beside a new failed action as if both describe the same attempt.
- The preferences selector uses React Redux's existing `shallowEqual` instead of producing an unstable selected object on unrelated store updates. No new store or synchronization layer.

## Files

- `src/features/meal/FoodCommandCenter.tsx`: distinct operation outcomes and retry, local race/submission guards, stable selector.
- New `src/features/meal/FoodCommandCenter.test.tsx`: eight rendered regression cases, including all three languages.
- This report. No changes to meal API, `mealCloudSync`, scanner, photo recognition, food catalog contracts, backend storage or domain calculations.

## Verification

| Check | Result |
| --- | --- |
| Focused UI / source / cloud-sync tests | PASS: 22 tests in 3 files |
| `npm test` | PASS: 1814 tests in 254 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS |
| Bundle | PASS: 159 JS chunks, 3 initial assets, 1120.86 KiB initial payload; unchanged from F7 |
| Contracts / architecture / cycles / dead code | PASS |
| Production dependencies / security | PASS: 0 reported vulnerabilities |
| SEO | PASS: 19 checks |

Logs: `logs/f14-*.log`. Tests prove recent-only errors before any intake, explicit-quantity recovery, retry without meal creation, late-response isolation, newer-selection isolation, real intake failure, duplicate-submit prevention and no success without a confirmed outcome. Existing food/cloud tests remain intact.

## Browser Evidence

Used the existing isolated local preview at `http://127.0.0.1:5229`, synthetic QA F and separate SQLite; no production account or external food/AI/mail/Telegram service was used.

Through the actual Add screen, selected the existing Oats product, explicitly chose 100 g and submitted once. Backend confirmation produced "Added to the current meal: Oats +100 g" without a recent-list warning. After F5, Day showed exactly one breakfast entry, Oats, 100 g, 389 kcal. Native screenshot: `logs/f14-diary-restored-mobile.jpg`.

Error/retry/race states were exercised in rendered automated tests, not represented as a browser network-failure injection or a live storage-outage test. This package does not certify all food persistence concurrency or real-device camera/WebView behavior.

## Remaining Queue

F7 and F14 are locally accepted, not an all-product production-ready verdict. F10 still contains unrelated recipe/fridge/catalog modules under Templates. The existing Recipes page already supports `section` and `mealType`; any move must preserve those parameters and keep the catalog contribution workflow discoverable rather than deleting it. F11 still exposes an unsupported photo-analysis counter as zero and needs a separate honest metrics change. Recipe localization, female/family page compactness, native DB acceptance and external production/device checks remain separate work.

Read-only `.codex` knowledge files were not edited. Current implementation/acceptance is recorded in these dated reports. No commit, push or deployment.
