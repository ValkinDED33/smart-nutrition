# F8: Recipe Localization And Confirmed Library Feedback

Date: 2026-11-17. Local acceptance on dirty master, HEAD `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`.

## Verdict And Scope

F8's built-in recipe language mismatch is locally addressed. The supplement-language problem was already removed by F2; its current UK/PL/EN safety tests were rerun, not rewritten or replaced by supplement recommendations.

A separate library success-message defect was reproduced during the real journey and fixed with one product-code line plus seven rendered regressions. This does not mark all of F9 complete. Earlier dirty work is preserved. No commit, push, deployment, dependency, provider, credential, env, backend, storage or production-account changes.

## Root Cause And Fix

- All four built-in recipes had Ukrainian-only titles, descriptions and preparation steps. RecipeSection, NutritionLibraryPanel, fridge suggestions and SmartRecommendations reused this text regardless of app language.
- Recipes retain their existing default text, IDs, meal slots, ingredients, quantities and numeric nutrient fields. Optional `Recipe.textByLanguage` contains Polish/English text, using the same structured language-key pattern as other domain data. `RecipeText` and the pure `getRecipeDisplayText` helper own presentation only.
- RecipeSection and NutritionLibraryPanel use the selected-language view. Library search filters the text actually displayed, as well as the existing localized ingredient names.
- Fridge suggestions accept an optional language argument. Original three-argument callers retain their previous output. Language affects only title/description/missing-product labels; matching, coverage, ranking, dietary/allergy exclusions and inventory remain unchanged. The real callers pass `appLanguage`, including their memo dependencies.
- Fridge inventory, quick-add chips, search results and recommendation food/action labels reuse the existing `getProductDisplayName`. No canonical product name is overwritten.
- Custom/legacy recipes without localized metadata retain the user's own text, even when an ID happens to match a built-in recipe. Stored recipe-template names and the existing internal `Recipe: ` convention are not migrated or translated.
- RecipeSection and NutritionLibraryPanel preference selectors use existing Redux `shallowEqual`, so language/input rerenders do not produce unstable preference objects or repeat ingredient-search effects without a real preference change.
- Preparation-step translations are present and unit-tested. This package does not add a new preparation/details view or claim those previously unrendered arrays became a visible feature.

## Separate Feedback Defect

Before the fix, saving Salmon through Quick products produced Saved products (1) and a Remove from saved button, but its receipt said Removed from your library. The cloud operation had succeeded; the receipt was wrong.

ProductCard chose the confirmed `saveProduct` copy from current `isSaved`. The canonical response updates the store before completion, so the flag already describes the new state. The existing feedback hook already records the operation kind: saveProduct versus delete. The fix binds saveProduct to savedToLibrary; delete continues to use removedFromLibrary. No new feedback state, persistence path or shared-hook rewrite.

Regression tests failed on all three saving locales before the fix, then passed. They also exercise pending acknowledgement, a later unrelated saved-flag change, confirmed removal and a rejected save. Intake is never called by library-only actions.

## Files In This Package

- `src/domain/meal/types.ts`, `src/domain/meal/recipes.ts`: optional text metadata; complete PL/EN translations for four built-ins.
- New `src/domain/meal/recipeDisplay.ts`: one pure presentation resolver.
- `src/features/meal/RecipeSection.tsx`, `src/features/meal/NutritionLibraryPanel.tsx`: localized display/search, stable preference selection.
- `src/features/fridge/fridgeRecipeModel.ts`, `src/features/fridge/FridgeRecipePlanner.tsx`: localized output with canonical matching/actions intact.
- `src/features/meal/SmartRecommendations.tsx`: localized recipe and known-product recommendation/action text.
- `src/features/meal/ProductCard.tsx`: one confirmed-copy line for the separate receipt defect.
- New `src/domain/meal/recipeDisplay.test.ts`, `src/features/meal/RecipeLocalization.test.tsx`, `src/features/meal/ProductCard.libraryFeedback.test.tsx`.
- `src/features/fridge/fridgeRecipeModel.test.ts`, `src/features/meal/SmartRecommendations.test.ts`, `src/features/meal/SmartRecommendations.mobileContract.test.ts`: language/matching regressions and updated caller contract.
- This report.

## Automated Verification

| Check | Result |
| --- | --- |
| Focused recipe/fridge/recommendation/supplement tests | PASS: 52 tests in 6 files |
| Final feedback/recipe UI/product contract tests | PASS: 33 tests in 3 files; overlaps the recipe UI suite above |
| `npm test` | PASS: 1878 tests in 259 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS |
| Bundle audit | PASS: 160 JS chunks, 3 initial assets, 1120.90 KiB initial payload; unchanged from F10/F11 |
| Contracts | PASS: 178 checks |
| Architecture / cycles / dead-code / production dependencies | PASS |
| Security | PASS: 0 reported production dependency vulnerabilities |
| SEO | PASS: 19 checks |
| `git diff --check` | PASS |

Logs: `logs/f8-focused.log`, `logs/f8-final-focused.log`, `logs/f8-library-feedback-before.log`, `logs/f8-*.log`. No eager vendor import, new package or bundle threshold exception.

## Browser Acceptance

Used synthetic QA F in the existing isolated preview, `http://127.0.0.1:5229`, API 4429, SQLite `logs/f10-f11-preview-data/preview.sqlite`. External AI/mail/Telegram/product-catalog services are disabled in this helper. Normal image assets are not disabled. No production data or real user account was used, and no DB seed or hidden browser-state injection was needed.

- 144 recipe cases: four meal slots, UK/PL/EN, light/dark, widths 320/360/390/768/1024/1440. Titles fit their cards, document horizontal overflow is absent, existing add targets remain at least 44px high.
- Library queries in the active language found the dinner recipe: Ukrainian salmon, Polish avocado and English Salmon. Results displayed the corresponding language rather than just changing the surrounding controls.
- Followed Recent products -> save Salmon -> existing fridge quick-add -> 100 g in inventory -> F5. The record restored. In 18 fridge combinations (three languages, two themes, widths 320/390/1440), recipe text, inventory names and missing ingredients followed the language; coverage stayed 25%, quantity stayed 100 g, and no document overflow appeared.
- Observed the library receipt defect before the patch. After the patch, saving Cucumber showed Saved to your library and the saved action state. F5 restored two saved products. No meal was added by that save.
- Added the translated breakfast recipe once through the real recipe action. After F5 and opening Day, its original Oats 60 g, Greek yogurt 180 g and Banana 80 g remained as three breakfast entries, alongside the previous Oats 100 g and four dinner entries.
- Opened real Polish recommendations after those records existed. Both the explanatory recipe text and the Add recipe action used the Polish chicken/rice/tomato title. No extra recipe was submitted from recommendations.

Evidence: `logs/f8-browser-verification.json`. Native screenshots: `logs/f8-fridge-pl-mobile-final.jpg`, `logs/f8-library-pl-mobile.jpg`, `logs/f8-library-save-confirmed.jpg`, `logs/f8-recipe-pl-desktop-dark.jpg`. The saved-feedback DOM evidence includes the confirmed message; its native screenshot primarily shows the updated saved state, not an artificially repositioned alert.

## Next Finding: N1 Recipe Nutrition Consistency

P2, reproduced during this package: the built-in breakfast card advertises 427 kcal, while its canonical ingredient quantities total approximately 436 kcal in the diary. The daily total rose from rounded 853 to 1289 after this single recipe. This is an existing manual nutrient-snapshot inconsistency, not a localization or failed-save bug.

Root owners: hand-entered macro fields in `src/domain/meal/recipes.ts`, canonical product nutrients in `src/domain/products/productCatalog.ts`, and the existing `calculateMealTotalNutrients` in `src/features/meal/mealSlice.ts`. Recipe rendering/recommendation selection reads the former; diary intake calculates the latter from ingredients. F8 intentionally does not alter the numbers or introduce another calculator.

Next safe package: share the existing pure calculation at its proper domain boundary, derive all built-in recipe totals from the same ingredient quantities, preserve IDs and persisted entries, and verify recipe cards/library/recommendations against the actual diary totals. Update F8's old-value preservation test deliberately to calculation-equivalence assertions in that package. Do not weaken canonical intake tests or rewrite saved user data.

## Limits And Knowledge Drift

- F8 is accepted locally, not an all-product or production release verdict. N1, remaining F9 copy, profile/women/family compactness and the rest of the historical queue remain open.
- Real camera/WebView/PWA rollout, production Telegram/AI delivery and native MongoDB/PostgreSQL acceptance were not performed here. Their implementations were not changed.
- No machine translation of user-authored content or external catalog entries is claimed. Unknown products keep their source names; built-ins use existing structured translations.
- `.codex` is read-only and unchanged. Carry forward: recipe text now resolves from optional locale metadata; all four food presentations use it; library receipts are keyed to the confirmed operation, not the post-save flag. Existing backend source-of-truth, food persistence, AI and role contracts remain intact.

## Subsequent Acceptance

N1 was addressed locally later on 2026-11-17. See [N1 recipe nutrition consistency](N1_RECIPE_NUTRITION_CONSISTENCY_2026-11-17.md) for derived totals, preserved imports/data, the final complete gate and browser F5/relogin evidence. The original F8 observations above remain the historical pre-N1 record.
