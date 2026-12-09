# Landing Accessibility And Account Name: 2026-11-15

## Scope

Two owner-requested local packages on current master, without a global refactor:

1. Remaining landing contrast/touch-target defects and Markdown llms.txt.
2. A pencil to edit the account name, for all users, only inside account settings.

No commit, push, deployment, real email, production account rename or production
database mutation was performed. The owner's later settings-only editor request
was implemented instead of hard-coding ADMIN for administrators.

## Landing Contrast

The offending AI Timeline product label used the decorative slide color #22d3ee
directly on white: approximately 1.81:1. Other slide colors had the same problem.
The existing MUI color utilities now derive readable text shades, retaining the
slide's hue: darken(tone, 0.5) in light mode, lighten(tone, 0.25) in dark mode.
Decorative artwork colors remain unchanged. No landing copy was changed.

AI Timeline reference pairs:

- Light: #22d3ee -> rgb(17,105,119), #116977; approximately 6.33:1 on white.
- Dark: #22d3ee -> rgb(89,222,242), #59def2; approximately 11.15:1 on #0f172a.
- Across all six product labels, minimum reference contrast is 5.49:1 on white
  and 6.20:1 on #0f172a. Tests use the actual rendered label styles, not copies of
  the color derivation.

Repeated muted/feature-secondary landing text now uses the additive existing-theme
token --sn-text-secondary-strong: #475569 light / #cbd5e1 dark, replacing local
alpha-based colors. This is not pure white and does not change global text.secondary
for unrelated screens. Tests verify representative white, mint, blue-tinted and
dark surfaces above the normal-text 4.5:1 requirement.

Reference: [WCAG AA contrast minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).

## Carousel Targets

- Six native buttons: fixed 44x44 CSS px at all viewports, 4px between targets.
- Visual dots remain 10x10px; the active pill remains 30x10px, rendered inside
  the button's pseudo-element. Changing slides no longer changes target width.
- Previous/next remain 44x44 mobile and 58x58 desktop. Their labels and actions
  are preserved; the group has room to wrap instead of squeezing the buttons.
- Below 360px, indicators form two rows of three. Wider layouts retain six in
  a row. The containing controls wrap where the available width requires it.
- aria-label and aria-current are unchanged. Native Tab, Enter and Space work;
  visible focus uses the contrast-safe shade rather than a faint decorative tone.

This implements the owner's 44px target rather than claiming that 44px is the
WCAG AA minimum. [WCAG target-size guidance](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html).

## llms.txt

The existing file already had an H1. Its public URLs were plain text, not Markdown
links. It now has this structure:

```markdown
# Smart Nutrition

> Smart Nutrition is an AI-first wellness and nutrition platform ...

Canonical site: [Smart Nutrition](https://www.smart-nutrition.club/).

## Public Pages
- [Home](https://www.smart-nutrition.club/)
- [Ukrainian landing](https://www.smart-nutrition.club/uk.html)
- [Polish landing](https://www.smart-nutrition.club/pl.html)
...

## Supported App Languages
...

## Product Principles
...
```

The full file retains all 14 already-listed public routes, including the existing
English/Russian public pages and register/login, as Markdown links. Including the
canonical link, there are 15 links. Local files and the existing public-route SEO
allowlist are verified by tests/audit. Private authenticated routes are not links.
No WebMCP or ai-catalog functionality is advertised or added.

Local direct GET /llms.txt returned 200, Content-Type text/plain, H1 and 15 Markdown
links. The existing Node static server is also tested for actual-file GET/HEAD and
text/plain; no new production header/routing configuration was required.

## Account Name Pencil

- Entry: existing header account-settings link -> /profile#security -> account
  name and a 44px pencil. It is outside the expandable settings subsection so it
  is visible immediately. No pencil/editor was added on the avatar or elsewhere.
- All roles share the same component. UK/PL/EN labels, 2-80 characters, normalized
  whitespace, explicit Save/Cancel, Escape, pending state, localized duplicate/error
  handling and keyboard focus restoration.
- Uses existing authenticated PATCH /api/auth/profile through requestRemote.
  Sends only name + expectedUserId; no second API client/store or profile snapshot
  rewrite. The service verifies the expected account; session identity owns the
  write. Existing validation, uniqueness check and audit action are reused.
- Auth state updates only after a validated backend response. Requests abort on
  unmount and late responses cannot replace another signed-in user. userId, role,
  email, health data, saved onboarding, assistant settings and links stay unchanged.
- Real browser smoke on a synthetic local ADMIN account: pencil -> ADMIN -> save
  -> success -> F5 -> ADMIN restored. Cancel returned focus to the pencil. No
  production account, including the owner's account, was renamed during testing.

## Admin Inspection

Read-only public health check returned Render commit a0d53c1f495d, matching the
current local master before these edits. This rules out an older backend commit
for that check; it does not certify the owner's browser cache or private profile.

The local real Admin Center was opened with a synthetic ADMIN session. Its shared
EcosystemPulse and global helper read name/companionKind from the canonical profile;
there is no separate role-specific hard-coded AI runtime in that path. Compact 2D
appearance is deliberate in the operational/global shell, protected by existing
tests against eager 3D imports. No cosmetic renderer swap, AI model change or whole
admin redesign was made under the accessibility/name-editor scope. The owner's
actual signed-in production screen was not inspected, so its cached/saved visual
state is not declared fixed or current.

## Files

Landing package:

- src/pages/LandingPage.tsx
- src/shared/theme/AppThemeProvider.tsx
- src/pages/LandingPage.accessibility.test.tsx (new)
- public/llms.txt
- server/scripts/audit-seo-discovery.mjs
- server/runtime/staticFiles.test.mjs

Account name package:

- src/features/profile/AccountNameSetting.tsx (new)
- src/features/profile/AccountNameSetting.test.tsx (new)
- src/pages/ProfilePage.tsx
- src/shared/api/auth.ts
- src/shared/api/authRemote.ts
- src/shared/api/authRemote.test.ts
- server/services/authService.mjs
- server/services/authService.test.mjs
- This report (new).

## Verification And Boundaries

- npm test: PASS, 244 files / 1713 tests.
- npm run lint -- --quiet: PASS.
- npm run build: PASS, TypeScript and production bundle.
- npm run audit:bundle: PASS. No extra initial vendor imports/chunks; accepted
  existing lazy Three.js remains lazy and within the current audit policy.
- npm run audit:seo: PASS, all 19 checks, now enforcing llms H1/Markdown links.
- Architecture/dead-code audits: PASS; contract audit: 177 checks passed. Its
  first attempt was sandbox-blocked on a child git process, then passed with the
  required execution permission; no contract check was weakened.
- git diff --check and credential scan across pending changes/new files: PASS.
  .env, logs and .codex remain ignored. Nothing is staged.
- Real browser: 320px and 390px mobile, 1440px desktop, light/dark carousel,
  fixed target dimensions, no horizontal overflow, Tab/Enter/Space and visible
  focus. Account editor saved and survived reload on isolated SQLite.
- Browser console inspection after these flows: no captured warn/error entries.
- Bundle comparison: landing route +379 bytes, initial main +583 bytes (account
  API addition), no new direct vendor imports. No dependency was added.

The supplied PageSpeed baseline (Performance 96, Accessibility 90, Best Practices
100, SEO 100, FCP/LCP 0.8s) is owner evidence before this local package, not a new
measurement. No new PageSpeed run, improved score or unchanged FCP/LCP is claimed
from bundle checks or a development browser. Re-measure after owner publication.

Consciously unchanged: unsafe-inline, CSP nonce/hashes, HSTS/preload, CORS/security
headers, unused-JS cleanup, chunk strategy, auth roles/credentials, AI models,
assistant memory, 3D startup policy and unrelated product screens. Deploy matching
backend/frontend, with the backend expected-account guard available before using
the new editor in production.

Ignored local evidence: logs/current-tests.log, logs/current-lint.log,
logs/current-build.log, logs/current-bundle-audit.log, logs/current-seo-audit.log,
logs/current-bundle-comparison.log, logs/landing-mobile-dark.jpg and
logs/account-name-mobile.jpg. No ignored runtime evidence or credentials should be
included in the owner's commit.
