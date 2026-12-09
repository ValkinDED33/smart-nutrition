# F10 / F11: Food Navigation And Honest Admin Statistics

Date: 2026-11-17. Local acceptance on the current dirty master checkout, HEAD `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`.

## Scope And Verdict

F10 and the unsupported-counter part of F11 are locally accepted. F11's single admin H1 was already implemented in Phase 1C and is regression-tested here. This is not an all-product or production-release verdict. Previous F1/F2/F7/F14 and shell changes are preserved. No commit, push, deployment, dependency, provider, credential, environment or production-data changes.

## F10

- Templates now mounts only the existing YesterdayRepeater and TemplateVault. Removed the duplicate blueprint, recipe, fridge and catalog screens from this section, not their implementations.
- Recipes and Fridge are real router links to the existing `/recipes?section=recipes|fridge&mealType=...` views. Both have a minimum 44px height, ordinary keyboard/link behavior and the existing theme tokens.
- The existing CatalogContributionCard is available under Add / New product. The quick-search Catalog form recovery opens this exact workspace, not Templates or another search loop. Catalog submission remains moderation, not an invented successful meal intake.
- The selected Add tool is derived from a validated `tool` URL parameter instead of component-only state. A tool change updates section, mode, tool, meal type and focus together in one router update. F5, Back and direct links retain the chosen tool and meal. Unrelated query parameters remain intact.
- Existing photo/barcode deep links, lazy error/retry boundaries, canonical intake, quantities, template persistence and nutrition calculations are unchanged. Leaving a protein handoff preserves its effective lunch instead of silently reverting to breakfast.
- Yesterday's repeat action no longer occupies half an otherwise empty desktop grid. TemplateVault remains the existing framed tool, without an additional enclosing card.

## F11

The photo-analysis service returns vision/fallback drafts but has no authoritative persisted total of all analyses. General AI request usage, saved meals and progress photos are not interchangeable with this metric. Counting one of them would create another misleading number.

All three storage adapters and the legacy admin repository fallback now return `photoAnalysesTotal: null`. The existing endpoint/key is retained; its declared type is explicitly `number | null`. The UI shows localized Data unavailable in both platform statistics and the moderation summary, with an explanation that unavailable does not mean no analyses occurred. A future real numeric count, including zero, remains supported and tested.

No metric table, migration, tracking service or AI runtime was added. Roles, permissions, other counters and their SQL/queries are unchanged. Frontend and backend should be released together: an old cached client still uses its old null-to-zero rendering until updated. No real aggregate is claimed as implemented.

## Files In This Package

- `src/pages/MealBuilderPage.tsx`: composition, real recipe/fridge links, catalog workspace, atomic URL navigation.
- `src/features/meal/foodCommandCenterModel.ts`: validated Add-tool type/resolution and tool-only deep links.
- `src/features/platform/AdminCenterCard.tsx`: unavailable copy/presentation in UK/PL/EN, explanatory text, smaller nonnumeric value.
- `src/shared/types/platform.ts`: nullable photo counter.
- `server/storage/sqlite.mjs`, `server/storage/mongo.mjs`, `server/storage/postgres.mjs`: only the unsupported photo counter changed to null; earlier unrelated dirty work preserved.
- `server/repositories/mongoAdminRepository.mjs`: the same honest fallback value.
- New `src/pages/MealBuilderPage.navigation.test.tsx`: 12 rendered routing cases across the existing meal and recipe pages.
- New `server/repositories/mongoAdminRepository.test.mjs`: eight storage/repository/controller and source-contract cases.
- `src/features/platform/AdminPresentation.test.tsx`: five rendered localized unavailable/zero/nonzero cases added to the existing suite.
- `src/pages/MealBuilderPage.contract.test.ts`, `src/features/meal/FoodCommandCenter.contract.test.ts`, `src/shared/ui/visualSystemContract.test.ts`, `server/scripts/audit-smart-nutrition-contracts.mjs`: replace obsolete blueprint/Templates routing assertions with the current worker, catalog and compact-page contracts. Canonical food/assistant guards remain.
- `server/scripts/test-native-storage.mjs`: the protected native acceptance runner now checks null through both independent connections when dedicated Mongo/PG QA databases are supplied.
- This report.

## Automated Verification

| Check | Result |
| --- | --- |
| Focused navigation/model/contracts | PASS: 31 tests in 4 files |
| Focused admin presentation/storage/repository/controller | PASS: 32 tests in 2 files |
| Final navigation/visual contract smoke | PASS: 20 tests in 2 files |
| `npm test` | PASS: 1839 tests in 256 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS |
| `npm run audit:bundle` | PASS: 160 JS chunks, 3 initial assets, 1120.90 KiB initial payload |
| `npm run audit:contracts` | PASS: 178 checks |
| Architecture / cycles / dead-code audits | PASS |
| Production dependency audit | PASS |
| Security audit | PASS: 0 reported production dependency vulnerabilities |
| SEO discovery audit | PASS: 19 checks |
| `git diff --check` | PASS |

Initial assets remain three; no new eager vendor import. Initial payload was 1120.86 KiB at F14, now 1120.90 KiB (+0.04 KiB). One more lazy chunk is produced by the changed import graph. MealBuilderPage is smaller: 46.81 kB / 16.84 kB gzip at F14, now 45.43 kB / 16.31 kB gzip. Existing lazy 3D size exception remains; no new exception or threshold changes.

The first full test runs caught remaining source assertions requiring the removed blueprint and its avatar prop on MealBuilderPage. They were updated to assert the actual FoodCommandCenter worker's canonical profile name/appearance, not removed or skipped. The final complete run is green.

Logs: `logs/f10-focused.log`, `logs/f10-final-focused.log`, `logs/f11-focused.log`, `logs/f10-f11-*.log`.

## Browser Acceptance

Used the existing local preview at `http://127.0.0.1:5229`, synthetic QA F, API 4429 and a copied isolated SQLite under `logs/f10-f11-preview-data`. Real AI/mail/Telegram/external food services are disabled in this helper. No production account, DB, real message or external provider request was used.

- 36 final unique Templates combinations: UK/PL/EN, light/dark, widths 320/360/390/768/1024/1440. No document horizontal overflow; both recipe links are at least 44px tall and remain within the document.
- 18 admin statistics combinations: UK/PL/EN, light/dark, widths 320/390/1440. Unavailable values fit; no document overflow; one H1.
- Opened Recipes by Enter from Templates with dinner selected. Added the existing salmon/avocado recipe once through the real UI. After reload, the diary contained exactly its four dinner ingredients (464 kcal) alongside the earlier breakfast Oats entry. No duplicate quick-add implementation or client-only success.
- Browser Back returned to Templates; Fridge opened the matching dinner view.
- Opened New product from Add, reloaded, and confirmed the selected Add/New product tabs and dinner remained. This proves navigation restoration, not persistence of unsubmitted catalog field values.
- Typed a synthetic unmatched query, used the actual Catalog form recovery, and reached the existing moderation form with dinner preserved. No catalog submission was sent.
- Home/End on the Add-tool rail changed the selected URL-backed tool and retained dinner. Tab reached the Fridge link with a visible 2px theme-colored focus outline.

Evidence: `logs/f10-f11-browser-verification.json`. Native screenshots include `logs/f10-f11-templates-uk-mobile-final.jpg`, `logs/f10-f11-templates-uk-desktop-final.jpg`, `logs/f10-f11-catalog-recovery-mobile.jpg`, `logs/f10-f11-admin-mobile.jpg`, `logs/f10-f11-admin-uk-desktop.jpg`.

## Limits And Next Queue

- Mongo/PG assertions in the regular suite are source contracts, not live database integration. Dedicated QA DB connections are still absent. Native acceptance is prepared, not claimed as run.
- Real-device camera permissions, Telegram WebView, production Telegram delivery, paid/free AI availability, production cache/PWA rollout and a new Lighthouse score were not tested in this package. Their runtimes and contracts were not changed.
- Starter recipe names still include Ukrainian content in the English recipe view, consistent with the existing F8 localization finding. Do not mark F8 complete because navigation now works.
- F9 user-facing copy, remaining profile/women/family compactness and the rest of the historical audit queue require their own targeted work. This package does not certify them as finished.
- `.codex` is read-only here and was not edited. Knowledge drift to carry forward: Templates is no longer a multi-module warehouse, Add-tool navigation is URL-backed, and the photo statistic is explicitly nullable/unavailable. Canonical backend source of truth, one food/AI runtime and existing role gates remain unchanged.
