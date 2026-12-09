# F6: Profile Compactness And Navigation

Local implementation started on 2026-11-18; final responsive verification on 2026-12-09, Europe/Warsaw.

## Result

F6 is complete locally within the profile composition scope. This is not acceptance of every product screen or a production deployment. Existing dirty work was preserved; no commit, push or deployment was performed.

The root cause was composition: full Telegram/support modules, repeated reports and secondary settings appeared together before or inside unrelated profile sections. The fix uses the existing routes, components and canonical cloud actions rather than introducing another settings or persistence system.

Specialist boundaries: `smart-nutrition-chief` / `smart-nutrition-brain` for canonical ownership, `production-fixer` for scoped composition, `mobile-guardian` for responsive and keyboard behavior, `release-guardian` for checks, and `knowledge-curator` for this durable acceptance record.

## Implementation

- Telegram and Support have real profile tabs. Their full components mount only while selected. The existing header Telegram entry remains; `/profile#telegram-connect` resolves to the Telegram tab rather than silently falling back to Data.
- The selected section is the only mounted tab panel. The page is keyed by account owner; changing users does not retain the previous account's selected content.
- Data, Security, Motivation and Assistant no longer render all secondary tools at once. Native, keyboard-operable disclosures have at least 44px height, visible focus, `aria-expanded` and `aria-controls`.
- Disclosure children mount on first opening and remain mounted after collapse. This preserves an entered value when closing/reopening a group; it does not promise persistence across tab changes or logout.
- Security keeps editable account name and honest cloud-save/error state visible. Notifications, reminders/tasks and account export/session/deletion controls remain available in named groups. Destructive account actions were inspected, not executed.
- Assistant name, goal, role, tone and primary support text remain visible. Appearance, toolbelt, memory/support preferences and progress are grouped. Existing save and failure behavior is unchanged.
- The assistant studio entry uses the existing localized `/assistant/shop` route and canonical cosmetic state. No new assistant, purchase system or renderer was added.
- Duplicate profile body charts, weekly reports and diary history are replaced by links to existing Progress and Meals routes. The unique `MealDayOverview` sharing flow is retained in an explicit Goal disclosure; it is not deleted or hidden from dead-code checks.
- EcosystemPulse's existing disclosure also has a 44px minimum hit area.
- Active tabs reveal themselves horizontally after selection, translated label changes and window resizing. This does not vertically scroll the page on resize; the existing deep-link content scroll remains.
- New labels cover UK/PL/EN and use the existing light/dark styling.

## Files

Product composition:

- `src/pages/ProfilePage.tsx`
- `src/features/profile/ProfileSectionTabs.tsx`
- `src/features/profile/ProfileSettingsDisclosure.tsx` (new)
- `src/features/profile/AssistantCustomizationCard.tsx`
- `src/features/profile/CompanionShopEntryCard.tsx`
- `src/features/assistant/EcosystemPulse.tsx`

Regression coverage and contracts:

- `src/pages/ProfilePage.navigation.test.tsx` (new)
- `src/features/profile/ProfileSettingsDisclosure.test.tsx` (new)
- `src/features/profile/AssistantCustomizationCard.presentation.test.tsx` (new)
- `src/features/profile/ProfileSectionTabs.interaction.test.tsx`
- `src/features/profile/AccountDataCard.contract.test.ts`
- `src/features/profile/featureWarehouseContract.test.ts`
- `src/features/profile/CompanionShopLocalization.test.tsx`
- `src/features/assistant/AiCompanionPage.contract.test.ts`
- `src/shared/ui/visualSystemContract.test.ts`
- `server/scripts/audit-smart-nutrition-contracts.mjs`

Earlier approved changes in these same files remain part of the uncommitted batch. This list describes F6 ownership, not a command to commit only these paths.

## Browser Acceptance

All browser testing used the isolated local preview at `http://127.0.0.1:5229`, API 4429 and synthetic SQLite accounts. External AI, mail, Telegram delivery and catalog calls were disabled. No production account or database was changed.

Historical November evidence: `logs/f6-profile-browser-verification.json`.

- ADMIN and USER matrices each covered 168 states: seven tabs x three languages x two themes x widths 320/390/768/1440. The USER matrix was repeated after the pulse hit-area correction.
- Additional Goal cases verified that unique meal sharing remained accessible after its restoration. Additional personal-settings cases checked real disclosure content and links.
- Keyboard Enter toggled disclosures; focus was visible; measured summary targets were at least 44px after correction.
- Canonical body-progress navigation reached existing measurements/photos. Female/family entry eligibility remained covered by source/unit checks, including a stale auth gender snapshot.
- Synthetic account name was saved with backend confirmation, restored after refresh/relogin, then restored to its original value.

Stable same-account, dark-theme document heights in CSS px:

| Width | Section | Before | After |
| --- | --- | ---: | ---: |
| 390 | Data | 1904 | 1089 |
| 390 | Security | 1290 | 1203 |
| 390 | Motivation | 1235 | 844 |
| 768 | Data | 2902 | 976 |
| 768 | Security | 2509 | 1273 |
| 768 | Motivation | 4096 | 844 |
| 768 | Assistant | 3377 | 1603 |
| 1440 | Data | 2874 | 1003 |
| 1440 | Security | 2529 | 1335 |
| 1440 | Motivation | 3559 | 900 |
| 1440 | Assistant | 3192 | 1599 |

The initial 390px Assistant baseline had uncertain lazy-loading completeness and is deliberately excluded from before/after claims.

Final December evidence: `logs/release-2026-12-09-browser.json` and `logs/release-2026-12-09-profile-mobile.jpg`.

- Fifteen profile observations: Data/Security/Assistant/Telegram-alias/Support at 320/390/1440px. No document horizontal overflow, unexpected full Support/Telegram modules or summary targets below 44px.
- A separate resize/language run found an off-screen selected tab. The horizontal reveal fix and two regression tests were added, then all eight PL/EN x light/dark x 320/1440 observations passed.
- A fresh synthetic name save, F5 restore and restoration of the original name all succeeded through the normal UI.
- Windows SQLite I/O prevented reopening the old QA fixture. Its files were retained; the final run used a separate copied QA fixture under `logs/release-2026-12-09-preview-data`. This is not proof of native MongoDB/PostgreSQL behavior.

Screenshots/JSON/logs are ignored local evidence, not application source or credentials to commit.

## Validation And Boundaries

Focused F6 coverage passed before release integration. The final complete automated results, dependency updates and deployment checklist are recorded in [the release handoff](RELEASE_HANDOFF_2026-12-09.md).

No AI provider/model/key, recommendation logic, backend persistence API, role permission, Telegram binding/delivery contract, cosmetic price, CSP/CORS/HSTS or production record was changed by F6. Existing actions are recomposed, not replaced with fake links or local-only saves.

The next separate page-composition work is women/family and coach compactness. This report does not certify their complete UX, camera hardware, native WebView/PWA updates or real external delivery.

## Knowledge Carry-Forward

The frozen November master audit is not rewritten as if these changes existed at audit time. `.codex` remains ignored/read-only; this report records the newer local milestone without changing historical ADRs or claiming live production acceptance. Preserve canonical routes/actions, selected-only tab mounting, deferred-but-retained disclosure children and mutable identity separate from stable `userId` ownership.
