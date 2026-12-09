# F7: Assistant Studio Acceptance

Date: 2026-11-17. Approved scope: `F7_ASSISTANT_STUDIO_PLAN_2026-11-17.md` and the user's authorization to continue through completed/verified packages.

Implemented locally. No commit, push, deployment, production credentials/account/data/env changes or new dependencies. Existing Phase 1/F1/F2 work remains intact. This report covers F7, not all-product release readiness.

## Root Causes And Changes

- The faux seven-item desktop menu was replaced by real appearance and existing name/style destinations. Unsupported voice/greeting/motion/theme controls and their obsolete copy were removed rather than implemented as a second system.
- The catalog no longer has a nested vertical scroll. Pages contain at most six items below 1200px and twelve on wider screens. All 40 available items remain reachable. Filtering resets pagination without changing the preview or making a purchase.
- A compact preview and confirmation precede the catalog on mobile and sit beside it on desktop. Native named preview buttons expose pressed state; focus/hover alone do not equip or buy. Mobile activation brings the preview into view and moves focus to its heading.
- Only the separate Apply/Buy-and-Apply action calls the unchanged canonical companion operation. Paid confirmation includes the exact existing catalog coin price. A synchronous in-flight guard prevents duplicate UI submissions. Owned, active, insufficient balance, unconfirmed loading, loading failure, apply failure and pending states remain distinct.
- Chat explicitly opens with the current saved assistant. An unsaved preview does not replace the equipped appearance or cause an implicit purchase. Owner-keyed local presentation prevents another account inheriting the prior preview.
- Actual avatar geometry is taller than the requested width for robot art. Dedicated 96px tile art slots at size 56 and a 144px preview slot at size 88 prevent imagery from covering names/actions. The confirmation action reserves at least 64px for localized price labels; other controls meet 44px hit areas.
- The existing `/profile#assistant` destination used to load at the top of the long profile with a closed mobile disclosure. Profile sections now scroll after mounting for valid hashes, respect header/tab offsets, and assistant settings open directly. Existing name/style fields precede secondary worker information; the shop entry follows settings. No settings logic, cloud-save contract or parallel form was added.
- Page/entry copy incorrectly used legacy content `language`, which falls back to Ukrainian for English. Both now use `appLanguage`, matching the studio. UK/PL/EN have no mixed-language studio headings.
- Existing semantic theme colors replace shop-specific forced-dark panels. Capabilities are a closed-by-default native disclosure containing actual canonical manifest destinations, not another decorative module shelf. Heavy rendering remains in the existing lazy/guarded avatar path.

## Files

- `src/features/profile/CompanionShopCard.tsx`: bounded catalog, explicit preview/confirmation, owner reset, actual links, semantic colors and compact asset framing. Retains the existing catalog, price/ownership helpers, companion query and cloud selection service.
- `src/pages/CompanionShopPage.tsx`, `src/features/profile/CompanionShopEntryCard.tsx`: supported, localized product copy and canonical language.
- `src/features/profile/ProfileSectionTabs.tsx`, `src/pages/ProfilePage.tsx`: mounted hash navigation and direct assistant disclosure, with existing settings before the shop entry.
- `src/features/profile/AssistantCustomizationCard.tsx`: presentation order only; existing name/style fields precede the worker toolbelt.
- New `CompanionShopCard.test.tsx`, `ProfileSectionTabs.interaction.test.tsx`, `CompanionShopLocalization.test.tsx` under `src/features/profile`.
- `src/features/profile/featureWarehouseContract.test.ts`: obsolete nested-scroll/orbit/layout assertions replaced with bounded-page, native-preview and real-destination guards. Purchase, catalog availability, canonical manifest, dedicated route and renderer guards retained.
- Approved plan status and this report. No backend application files changed in F7.

## Automated Verification

| Check | Result |
| --- | --- |
| `npm test` | PASS: 1806 tests in 253 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS: TypeScript and Vite |
| Bundle audit | PASS: 159 JS chunks, 3 initial assets, 1120.86 KiB initial payload |
| Contracts | PASS: 178 checks |
| Architecture | PASS: no layer violations |
| Cycles / dead code / production dependencies | PASS |
| Production dependency security | PASS: 0 reported vulnerabilities |
| SEO | PASS: 19 checks |

Logs: `logs/f7-*.log`. Rendered tests cover every catalog page, filter reset, preview independence, actual native controls, explicit server receipt, duplicate submission prevention, paid price/balance, locked/error/retry, owner changes, no preview-triggered mutation, existing settings/chat navigation and language fallback regression. Existing backend reward/purchase and companion receipt tests remain in the full suite.

Initial asset count/vendor set are unchanged. Payload increased by 0.03 KiB compared with F1's 1120.83 KiB. The lazy shop chunk decreased from 25.48 kB / 8.79 kB gzip to 15.36 kB / 5.97 kB gzip. A new heavyweight disclosure import was removed after the first build; the final UI vendor is unchanged at 400.20 kB. Existing lazy Three.js warning remains accepted by the bundle audit. No Lighthouse/FCP/LCP score is claimed.

## Browser Evidence

Used `http://127.0.0.1:5229/assistant/shop`, isolated QA SQLite, synthetic E/F accounts, no external AI/mail/Telegram. QA F's disposable companion balance was explicitly seeded to 1000 only in `logs/f1-final-preview-data/preview.sqlite` for the cosmetic-purchase test; no application reward rules, prices, real funds or production data were modified.

- Free Neon selection confirmed through the existing UI and restored after F5.
- Paid Cosmos preview showed exactly 240 coins, with balance still 1000 before confirmation. Confirmed purchase changed it to 760 once. Active Cosmos and balance 760 survived F5 and logout/relogin.
- All 40 catalog items were reached through pages without additional purchases. All 40 tile art/name bounds passed; the earlier robot/name overlap was fixed and rechecked.
- Enter and Space activate preview controls. Focus moves to the mobile preview heading; previewing Crystal did not change the saved Cosmos or balance. Its price label fit on a short 320x568 screen, clear of bottom navigation.
- The settings link opens the existing expanded form in the selected profile section. Browser Back returns to the studio with the confirmed appearance, not an unsaved preview. No accidental purchase or autosave occurred from these actions.
- Final matrix: 36 measurements, UK/PL/EN in both themes at 320/360/390/768/1024/1440 CSS px. Correct H1 language, six/twelve bounded items, no horizontal document overflow, no collection vertical scroll, mobile preview before catalog, controls at least 44px, confirmation 64px, no clipped control labels.
- Secondary preview text measured RGB 82/98/122 in light and 167/181/200 in dark; active status uses the existing success palette (46/125/50 and 102/187/106 respectively). Native screenshots were visually inspected in both themes.

Evidence: `logs/f7-browser-verification.json`, `logs/f7-final-en-dark-mobile.jpg`, `logs/f7-final-uk-desktop.jpg`, `logs/f7-short-phone-320.jpg`. The pre-fix screenshots remain diagnostic evidence, not final acceptance images.

## Limits And Next Step

Native Android/iOS/WebView, PWA recovery, production rollout, live AI/Telegram and native MongoDB/PostgreSQL transaction acceptance were not rerun. Their separate verification requirements remain. F7 did not change purchases/rewards, server authority, models/providers, AI behavior, memory, prices, permissions or persistence schemas.

Read-only `.codex` knowledge files were not edited. This report records the studio contract and source-test drift instead. The local product is not declared production-ready merely from these checks.

F7 is locally accepted. Next separate bounded item: F14, distinguishing recent-product preference failures from meal-add failures without changing canonical intake logic.
