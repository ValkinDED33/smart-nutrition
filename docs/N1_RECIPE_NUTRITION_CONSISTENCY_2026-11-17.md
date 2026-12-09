# N1: Recipe And Diary Nutrition Consistency

Date: 2026-11-17, Europe/Warsaw. Local acceptance on dirty master, HEAD `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`.

## Verdict

N1 is locally accepted. Built-in recipe nutrition is derived from the same ingredient calculation used by the diary, instead of a separate manually maintained macro snapshot. Earlier F1/F2/F7/F8/F10/F11/F14 work is preserved. No commit, push, deployment, dependency, env, credential, provider, backend, storage schema or production-data changes.

## Root Cause

`src/domain/meal/recipes.ts` had four manually entered calorie/protein/fat/carbohydrate totals. Recipe cards, library and recommendation selection consumed them. Adding a recipe persisted its original ingredients; the diary calculated their actual weighted totals. These values diverged even though saving worked correctly.

Before the change, the new recipe/diary equivalence tests failed for all four built-ins. The four restoration tests already passed. See `logs/n1-before.log`.

## Change

- Moved the existing frontend `calculateMealTotalNutrients` implementation, unchanged mathematically, into the existing pure domain module `src/domain/meal/nutrients.ts`. It accepts readonly product/quantity items, so a recipe no longer needs fabricated diary IDs/timestamps just to calculate nutrition.
- `mealSlice` imports and re-exports that exact function. Existing callers retain their public import and behavior. An identity test guards against a second calculator being introduced.
- Private recipe definitions omit macro fields at the type boundary. The published `recipes` array derives its four numeric fields from the original ingredient objects and quantities. No extra catalog or persistence path.
- Recipe and library calorie labels round only at rendering, with `toFixed(0)`. Existing macro labels retain one decimal. Recommendations already had presentation rounding and automatically consume the corrected totals, including their existing numeric filtering/ranking.
- IDs, meal slots, product IDs, quantities, localized text, dietary/allergy checks and user templates are unchanged. Historical saved meal/product data is not migrated or rewritten.
- The backend calculator and its per-100 semantics are unchanged. This package consolidates frontend calculation, not frontend/backend runtimes or API contracts.

## Corrected Values

These are internal consistency values from the existing product catalog, not newly verified food-label or medical measurements.

| Built-in meal | Previous kcal | Ingredient total kcal | Displayed kcal | Displayed protein / fat / carbs (g) |
| --- | ---: | ---: | ---: | --- |
| Breakfast bowl | 427 | 436 | 436 | 29.1 / 8.0 / 65.0 |
| Chicken/rice lunch | 527 | 537.6 | 538 | 56.4 / 6.7 / 59.4 |
| Salmon dinner | 464 | 463.6 | 464 | 33.3 / 30.4 / 15.3 |
| Cottage cheese snack | 333 | 367.05 | 367 | 34.1 / 16.7 / 25.5 |

Domain totals retain floating-point precision. Equivalence tests compare unrounded totals. The difference between two independently rounded daily labels need not equal an independently rounded recipe label; no rounding is inserted into persistence or accumulation to conceal that.

## Files In This Package

- `src/domain/meal/nutrients.ts`: canonical frontend calculation moved here, without a second formula.
- `src/features/meal/mealSlice.ts`: local use and compatibility re-export.
- `src/domain/meal/recipes.ts`: ingredient-derived macro totals; removal of four manual snapshots.
- `src/features/meal/RecipeSection.tsx`, `src/features/meal/NutritionLibraryPanel.tsx`: whole-kcal presentation.
- New `src/features/meal/recipeNutrition.test.ts`: all-recipe equivalence, restore invariants and legacy import identity.
- `src/domain/meal/nutrients.test.ts`: independent zero totals, fractional portions, every nutrient, unchanged g/ml/piece contract and nonmutation.
- `src/domain/meal/recipeDisplay.test.ts`: retains ID/slot/quantity guards; obsolete manual macro snapshots are replaced by stronger calculation-equivalence coverage, not silently accepted as correct.
- `src/features/meal/RecipeLocalization.test.tsx`: verifies the four displayed numeric chips in UK/PL/EN and rounded library kcal.
- `src/features/meal/SmartRecommendations.test.ts`: verifies the recommendation's displayed kcal comes from the selected derived recipe.
- This report and a subsequent-acceptance link in the F8 report.

## Automated Verification

| Check | Final result |
| --- | --- |
| Focused calculation/recipe/restore/localization/recommendation tests | PASS: 48 tests in 6 files |
| `npm test` | PASS: 1891 tests in 260 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS |
| Bundle audit, after the successful new build | PASS: 160 JS chunks, 3 initial assets, 1120.90 KiB initial payload, unchanged from F8 |
| Contract audit | PASS: 178 checks |
| Architecture / cycles / dead code / production dependency audits | PASS |
| Security audit | PASS: 0 reported production dependency vulnerabilities |
| SEO discovery | PASS: 19 checks |
| `git diff --check` | PASS |

Logs: `logs/n1-*.log`. A first build caught strict TypeScript index-access typing in the new synthetic test, not an application runtime failure. The test expectation now derives its independent expected values from the fixture index. The complete gate was rerun, including a fresh build before the final bundle audit; no earlier audit over stale build output is presented as final evidence.

The initial focused command was temporarily blocked by approval-review availability, not rejected as unsafe. After availability returned, it was rerun through the same approval path. No approval bypass or alternative test runner was used.

## Browser Acceptance

Used existing synthetic QA F at `http://127.0.0.1:5229`, API 4429 and separate SQLite `logs/f10-f11-preview-data/preview.sqlite`. External AI/mail/Telegram/product-catalog services remain disabled in this helper. Normal image assets are not disabled. No production account or data was touched.

- 48 card combinations: four recipes, UK/PL/EN, light/dark, widths 320 and 1440. Every calorie/macro chip uses the corrected display values; no clipped chips or document horizontal overflow.
- Six library checks: snack recipe at widths 320/1440 in all three languages. The library shows 367 kcal, matching its card and ingredients rather than the old 333.
- Actual recommendations displayed the chicken/rice recipe at approximately 538 kcal, not 527. Submitted it once through the existing recommendation action; the backend-confirmed receipt said it was added to the diary.
- After F5, Lunch contained exactly four entries: chicken breast 160 g, cooked rice 180 g, tomato 120 g, cucumber 120 g. Existing four breakfast and four dinner entries remained unchanged.
- Logged out through the normal interface and signed back into the same synthetic account. All twelve entries restored, with the same lunch quantities and the previous breakfast/dinner records. No fixtures were reseeded or injected.

Evidence: `logs/n1-browser-verification.json`, `logs/n1-recipe-uk-mobile-final.jpg`, `logs/n1-diary-after-relogin.jpg`. The local browser tab is left on the corrected recipe page; its viewport override is reset.

## Limits And Next Queue

- This closes N1 locally, not the entire product audit or a production release. Remaining F9 copy, profile/women/family compactness and the rest of the historical queue remain separate work.
- Product catalog accuracy, external food labels, cooking losses/yield and serving-unit redesign were not reassessed or changed. The fix makes current recipe claims agree with current canonical ingredient data; it does not introduce new nutrition advice.
- Camera/WebView/PWA rollout, production Telegram/AI delivery and native MongoDB/PostgreSQL acceptance were not tested here. Their implementations are unchanged.
- `.codex` is read-only and unchanged. Carry forward: the pure nutrient calculation lives in the domain module, mealSlice retains a compatibility export, and built-in recipe totals are derived rather than hand-entered. No backend/source-of-truth, food persistence or assistant contract was replaced.
