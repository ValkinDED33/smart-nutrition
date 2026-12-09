# F9: Public Copy And Trust

Implementation and local acceptance: 2026-11-17 to 2026-11-18, Europe/Warsaw.

## Result And Scope

The remaining public-copy part of F9 is complete locally. This is not a whole-product acceptance or production release. No commit, push or deployment was performed. Existing dirty work was preserved.

- Landing hero and scanner/reminder/chat explanations use user outcomes instead of backend contracts, food-flow implementation terms or provider fallback in UK/PL/EN.
- Food results still require review. Chat copy still distinguishes confirmed saves and missing information. Telegram reminders are described as available after connection, not as automatically delivered to an unlinked account.
- Shortened replacement explanations fit the existing two-line mobile presentation. No additional disclosure, longer page section or new runtime was introduced.
- Carousel indicator names now use Ukrainian, Polish or English. Native buttons, `aria-current`, keyboard behavior and the existing 44x44px hit areas are preserved.
- Removed the hardcoded `10 000+`/`10,000+` claim, fabricated initials and five-star decoration. They had no user-count or review data source. No replacement count or rating was invented.
- The public Telegram topic page had two further backend-facing phrases. They now explain connected context, confirmed saves and save failure in plain English. Canonical URL, metadata and navigation are unchanged.

## Existing F9 Boundaries Preserved

| Historical finding | Current owner / acceptance |
| --- | --- |
| User support UUIDs and registration delivery correlation | Phase 1C: user presentation hides raw ticket IDs; admin retains real IDs; registration keeps a closed diagnostic disclosure. API identities and correlation are unchanged. |
| Header Cloud OK / personal diagnostics | Phase 1C: honest confirmed/pending/error save state; operational panels only in the existing admin context with the same permissions. |
| Shop cloud-sync / second-assistant copy | F7: existing studio, explicit confirmed selection, canonical server purchase and appearance state, localized entry. |
| Fabricated admin photo count | F10/F11: unavailable rather than a fake zero. |
| Coach overview length and repeated presentations | Remains a separate page-composition task, not a provider/runtime change hidden in F9. |

The focused suite reran support, registration, admin-role/presentation, shop localization and canonical assistant-manifest contracts. This package did not re-execute production mail delivery or a production support conversation.

## Files Changed In This Package

- `src/pages/LandingPage.tsx`: localized public copy and indicator names; remove unsupported social proof and its unused icon/color/copy fields. Earlier accessibility/theme work in this file is preserved.
- `public/telegram-nutrition-assistant.html`: two plain-language list items, no URL or metadata change.
- `src/pages/LandingPage.accessibility.test.tsx`: language-aware render fixture and six UK/PL/EN x light/dark outcome-copy regressions. Exercises all six slides, focus, current selection and stable targets; rejects infrastructure jargon and unsupported social proof.
- `src/pages/LandingPage.themeContract.test.ts`: update literal copy expectations, preserving the assistant-identity checks; reject the unsupported count.
- `server/scripts/audit-smart-nutrition-contracts.mjs`: synchronize the old landing copy contract and add a regression guard for public copy, food review, confirmed saves, Telegram save failure and localized indicator names. No server runtime behavior changed.
- This report.

## Browser Acceptance

Used the existing isolated preview at `http://127.0.0.1:5229`, API 4429 and its separate synthetic SQLite QA data. External AI, mail, Telegram delivery and catalog services remain disabled. No production account, database, credentials or env values were used or changed. Logged out of synthetic QA F through the normal interface to inspect the public landing.

- Final matrix: 108 slide observations, six slides x UK/PL/EN x light/dark x widths 320/390/1440.
- 18 corresponding hero-layout observations. No document horizontal overflow, unsupported count or star-rating block remained.
- All replaced mobile explanations fit without clipping. This is not a claim that every pre-existing caption elsewhere has been rewritten or certified.
- Every indicator measured 44x44px in all cases; exactly one indicator had `aria-current=true`.
- Shift+Tab reached the preceding indicator. Enter selected it without losing focus. Keyboard focus had a visible 2px outline. Next/previous buttons wrapped correctly between the last and first slides.
- The direct public Telegram page rendered the new copy at 320 and 1440px without document overflow or clipped list text. It has its existing static dark styling, not a newly introduced theme system.
- A preliminary long chat explanation and a Polish Telegram explanation were clipped by the existing two-line mobile limit. They were shortened and the complete 108-case matrix was repeated before acceptance.

Evidence: `logs/f9-browser-verification.json`.
Native screenshots inspected visually: `logs/f9-chat-uk-mobile-final.jpg`, `logs/f9-hero-uk-desktop-final.jpg`, `logs/f9-telegram-public-mobile.jpg`.
The local tab remains on the guest landing with the viewport override reset.

## Automated Checks

| Check | Result |
| --- | --- |
| Focused UI/contracts suite | PASS: 69 tests in 7 files |
| `npm test` | PASS: 1897 tests in 260 files |
| `npm run lint -- --quiet` | PASS |
| `npm run build` | PASS, including TypeScript |
| `npm run audit:bundle` | PASS: 159 JS chunks, 3 initial assets, 1120.86 KiB initial payload |
| `npm run audit:contracts` | PASS: 179 checks |
| `npm run audit:architecture` | PASS: no dependency violations |
| `npm run audit:cycles` | PASS |
| `npm run audit:dead` | PASS |
| `npm run audit:deps` | PASS |
| `npm run audit:security` | PASS: 0 reported production-dependency vulnerabilities |
| `npm run audit:seo` | PASS: 19 checks |
| `git diff --check` | PASS |

Logs: `logs/f9-*.log`. The first new copy tests failed before implementation. Old literal-copy expectations in the theme and central contract audits also failed after the intentional wording change; they were updated to assert the new outcome language, not removed to suppress failures.

Compared with N1, initial assets remain three and payload changes from 1120.90 to 1120.86 KiB. Removing the unused star icon leaves 159 rather than 160 JS chunks. No dependency, eager vendor import or bundle optimization was added. The existing lazy Three.js chunk remains reviewed by the bundle audit. Lighthouse/FCP/LCP were not rerun; no new performance score is claimed.

## Deliberately Unchanged And Next Queue

- AI providers/models/keys, prompts, fallback/retry logic, memory, tool execution and all saved-action contracts.
- Auth, registration delivery, support IDs, roles/permissions, profile persistence, reminders, Telegram binding/delivery and native database adapters.
- CSP/CORS/HSTS, dependency versions, `llms.txt`, unrelated product code and all production records.
- Profile/women/family compactness, coach overview composition and remaining audit findings are still separate work. Real device/WebView/PWA rollout and native MongoDB/PostgreSQL acceptance are not certified by this copy package.
- `.codex` is read-only and unchanged. Carry forward the public presentation boundary in this report: explain real outcomes without exposing infrastructure or inventing social proof; keep support/admin diagnostics and canonical action confirmation intact.

HEAD remains `a0d53c1f495d845e39a7b2bd9f9487f7a5e78253`.
