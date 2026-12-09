# F7: Assistant Studio Usability Plan

Date: 2026-11-17. Status: approved by the user's instruction to proceed through verified packages, implemented and verified locally. See [implementation report](F7_ASSISTANT_STUDIO_2026-11-17.md). Findings below describe the pre-implementation baseline.

## Executive Summary

Next recommended package after locally verified F1/F2 and Phase 1: make the existing assistant appearance studio usable, compact and honest. Keep the existing catalog, images, renderer, balances, ownership and server-confirmed cosmetic selection. Do not build a second studio, AI runtime, settings store, voice service or billing module.

This is a source-verified follow-up, not a new production audit. The historical audit's scroll measurements are not claimed as fresh measurements of this worktree. Native MongoDB/PostgreSQL certification still requires dedicated disposable connections and is not silently waived.

## Selected Specialists

- Chief/brain: existing canonical ownership, cosmetic-only contract, bounded scope and accepted references.
- Production auditor/fixer: false affordances, recoverable selection and functional rather than string-only tests.
- Mobile guardian: single page scroll, compact layout, touch targets, focus and navigation at narrow/short viewports.
- AI architect: same assistant identity and memory; no promise of voice, greeting or animation features that have no implementation.
- Release guardian: tests, bundle/lazy-loading and quality checks after approved implementation.
- Knowledge curator: record current contract without claiming production verification or editing read-only `.codex`.

## Confirmed Findings

| Finding | Current evidence | User impact |
| --- | --- | --- |
| F7, false studio navigation | `src/features/profile/CompanionShopCard.tsx:718`: seven styled `Box` rows for skins/name/voice/personality/greeting/motion/themes, without navigation handlers | A menu-shaped promise that cannot be used; mobile hides the entire menu |
| F7, nested collection scroll | Same file, around line 887: every available filtered item is rendered inside a capped `overflowY: auto` grid | Two vertical scroll contexts; preview and confirmation are below the catalog on mobile |
| F7, preview interaction semantics | Same file, around line 930: focusable `Paper` with mouse/focus/click preview handlers and separate purchase buttons | Preview is not a native named keyboard control; hover can replace the preview; purchase is mixed into each repeated tile |
| F7/F9, misleading surrounding copy | `src/pages/CompanionShopPage.tsx:25`: cloud/second-assistant architecture explanation; shop subtitle promises movement character | Describes implementation or capabilities rather than a clear, supported appearance choice |
| F7, chat handoff | Shop calls `navigate('/coach?section=chat')` regardless of whether the previewed look was applied | The chat uses the saved appearance, not an unsaved preview; CTA must not imply otherwise |

Existing owner: `companionShopCatalog` -> `applyCompanionShopSelectionInCloud` / `refreshCompanionProgressInCloud` -> existing canonical companion backend. Actual assistant name/tone/personalization settings already live in `AssistantCustomizationCard` under `/profile#assistant`. That destination must remain discoverable, with its existing mobile disclosure behavior verified, not duplicated in the shop.

Baseline: 33 targeted tests in three files pass (`logs/f7-plan-baseline.log`). `featureWarehouseContract.test.ts` explicitly pins the current nested scroll, heights and layout strings. A green baseline therefore does not demonstrate that F7 is fixed. Replace obsolete presentation assertions with stronger rendered behavior checks, preserving canonical-selection and lazy-loading guards.

## Approved-If-Accepted Scope

### 1. Real Navigation Only

Replace the faux sidebar with the current appearance destination and an actual link to existing name/style settings at `/profile#assistant`, available on mobile and desktop. Remove Voice/Greeting/Motion/Theme menu entries that have no working destination; do not display fake disabled feature promises or add TTS to justify the menu. Keep existing cosmetic filters and their real catalog meaning.

Verify that the settings link opens the correct section and exposes the existing settings workflow. If a small disclosure/deep-link adjustment is necessary, keep it inside the existing profile section contract; do not add a second settings form or silently auto-save.

### 2. Compact Catalog And Predictable Scroll

Use ordinary document vertical scrolling on mobile, with no vertical scroll trap inside the catalog. Show a bounded page of catalog results, initially six on mobile and up to twelve on wider screens. Use accessible pagination and the existing category filters. Reset an out-of-range page after filtering; provide a truthful empty state. No items are deleted or made unavailable by pagination.

Keep selected-preview state independent of catalog pagination. Place a compact preview and its confirmation action before the catalog on mobile, beside it on desktop. Stable dimensions prevent character/card/status changes from shifting unrelated controls. No new fixed bar that competes with bottom navigation or the keyboard. Do not expand every tool description into a long repeated shelf; retain real destinations without a second feature dashboard.

Use existing visual assets, tokens and responsive shell. Keep the premium assistant identity, but avoid nested decorative section cards. No new image generation, eager renderer/vendor import, dependency or broad theme rewrite.

### 3. Explicit Preview And Confirmed Selection

Use a native named preview button within each repeated tile, with selected state, keyboard support and visible focus. Previewing, hovering, filtering, paginating and following the settings link must not purchase, equip, deduct coins or mutate assistant memory.

Have one clear confirmation action beside the preview. Distinguish Preview, Active, Owned, insufficient balance, saving and failed states. For paid cosmetics, show the exact catalog coin price at confirmation; use the existing server-authoritative purchase/equip operation unchanged. No invented local balance, success toast before acknowledgement, automatic purchase, price change or functional premium advantage.

Keep the chat destination `/coach?section=chat`. Present it as opening chat with the saved assistant; do not apply an unsaved preview implicitly or create a temporary parallel assistant. A failed selection leaves the last confirmed appearance intact and offers retry. Clear form-local preview intent when the owner changes; do not copy another account's selection.

### 4. Localized, Accessible Presentation

Update only studio/shop/entry wording needed for the real workflow in UK/PL/EN. Preserve stable identifiers/enums. Name/style refers to the existing settings, not to editing the user's account name on an avatar.

Interactive hit areas at least 44 CSS px, visible keyboard focus, named pagination controls and meaningful selected/current states. Preserve contrast in light/dark on actual surfaces without turning all secondary text white. Text and primary actions must fit 320px and short mobile heights without clipping or bottom-nav overlap.

## Expected Files

- `src/features/profile/CompanionShopCard.tsx`: layout, preview controls, bounded pagination, real settings link and supported copy.
- `src/pages/CompanionShopPage.tsx`, possibly `src/features/profile/CompanionShopEntryCard.tsx`: concise consistent entry/return wording and actual destinations.
- Existing profile section composition only if needed to make `/profile#assistant` expose its existing settings correctly; no broad Profile redesign.
- Relevant existing source-contract tests plus a rendered studio interaction test. Preserve companion cloud-sync, backend reward/purchase and renderer lazy-loading tests.
- A local verification report after implementation, including screenshots and changed files.

No new backend endpoints, services, tables, catalog, prices, currencies, reward policy, memory store or global state.

## Validation And Acceptance

1. Mouse, touch, Tab, Enter and Space can preview every available item through filters/pages. No preview-only interaction calls a mutation or deducts currency.
2. The initial catalog is bounded and every available item remains reachable; category changes and empty states are deterministic. Mobile has one vertical page scroll, not a second collection scroll trap.
3. Preview and confirmation are visible without first traversing the catalog. Buttons do not overlap bottom navigation; labels and prices fit UK/PL/EN.
4. Settings navigation works on mobile/desktop; browser Back returns to the studio through existing navigation, with no unsaved side effect.
5. Successful free selection and an affordable synthetic coin purchase use the existing canonical operation. F5/relogin show the saved appearance; failed/locked selection does not claim success. No real payments or production account changes.
6. An unconfirmed preview cannot be mistaken for the assistant already active in chat. Same name, memory and existing web/Telegram identity contract remain unchanged.
7. Rendered tests cover pagination, filter reset, keyboard selection, zero preview mutations, pending/error/retry, owner change and exact confirmation action. Update obsolete layout assertions without deleting behavioral safeguards.
8. Local browser acceptance at 320/360/390/768/1024/1440 and a short phone viewport; UK/PL/EN, light/dark; save native screenshots and a measurements ledger. Real native devices/WebView are not claimed verified from desktop emulation.
9. Run `npm test`, lint, build, bundle, contracts, architecture, cycles, dead-code, dependency, security and SEO audits. No increase in initial eager/vendor set. Report actual payload changes and any unexecuted checks.

## Risks And Stop Conditions

Changing visible controls must not alter purchase authority, already owned cosmetics or existing equipped items. Pagination must not hide the current preview or make available items unreachable. Do not conflate an owner-scoped view refresh with a successful mutation. Stop for approval if fixes require changing backend purchase/reward contracts, adding voice/billing services, changing assistant behavior/providers, a new persistence layer or a broad profile redesign.

No commit, push, deployment, production credentials/account/data/env changes, or work on unrelated modules. F1/F2 and prior dirty work are preserved.

## Remaining Queue Outside F7

- F14: recent-product preference failures still use a meal-save error; inspect and separate those existing action states in a later food package.
- F10/F8 remainder: templates still embed recipe/fridge/catalog tools; recipe copy/localization needs a dedicated composition pass, not a second food system.
- F11: all three storage adapters still return `photoAnalysesTotal: 0`; replace with a real supported measurement or explicit unavailable in a separate backend/metrics package. Admin h1 was addressed by Phase 1C, not this pending metric.
- Female/family/partner screen compactness remains a separate page phase; F1 draft persistence did not redesign those surfaces.
- PWA/real-device keyboard/camera/WebView, live Telegram delivery and production rollout/native database acceptance remain separate evidence, not inferred from local tests.

Knowledge drift: older memory/overview documents describe the previous onboarding and supplement behavior. F1/F2 reports record the locally verified changes; read-only `.codex` files are not rewritten here. No overall production-ready claim.

Next highest-impact action after F7 acceptance: the separate F14 food-action error fix. The user authorized moving to the next existing item after verification; contract expansion still requires a separate decision.
