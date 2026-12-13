# Smart Nutrition Quality Gate

This project uses local automated quality checks to keep async, architecture, security, dependency, SEO, bundle, contract, and dead-code issues from returning after manual audits.

## Commands

- `npm run quality` runs the full local gate: lint, build, bundle audit, SEO audit, tests, dependency audit, security audit, cycle audit, dead-code audit, architecture audit, and Smart Nutrition contract audit.
- `npm run release:gate` runs `quality` plus production configuration validation through `server:check`.
- `npm run audit:deps` checks the project production dependency contract.
- `npm run audit:security` checks runtime dependencies with a high severity threshold.
- `npm run audit:bundle` verifies startup bundle constraints and lazy-loaded heavy surfaces.
- `npm run audit:seo` verifies public search discovery files and metadata.
- `npm run audit:cycles` runs Madge against `src` and `server`.
- `npm run audit:dead` runs Knip.
- `npm run audit:architecture` runs dependency-cruiser with `.dependency-cruiser.cjs`.
- `npm run audit:contracts` verifies Smart Nutrition product, architecture, source-of-truth, repository cleanliness, and UX contracts.

The tracked `.github/workflows/quality.yml` runs `npm ci` and the existing `npm run quality` gate on Node.js 22 for pushes and pull requests to `master`. The local npm scripts above remain the canonical checks; CI does not replace live release acceptance.

GitHub Actions quality workflow added on 2026-12-10. The owner confirmed a green CI run for commit `b75a66c` on 2026-12-12; this records owner-provided evidence, not an independently inspected Actions run.

## ESLint Layer

ESLint keeps the existing TypeScript and React Hooks checks. These custom rules are now errors in the TypeScript/TSX scope:

- `unused-imports/no-unused-imports`
- `promise/catch-or-return`, `promise/no-return-wrap`, `promise/no-nesting`, `promise/no-promise-in-callback`
- `security/detect-object-injection`
- `sonarjs/no-collapsible-if`, `sonarjs/no-duplicate-string`, `sonarjs/no-identical-functions`

Reviewed bounded production lookups have local reasoned suppressions. The object-injection override is limited to the nine reviewed test files listed in `eslint.config.js`; it does not disable the rule for all tests.

`server/**/*.mjs` is covered by JavaScript recommended rules with Node globals, ECMAScript 2025 (including import attributes), and ESM. The ineffective ESLint `import/no-cycle` rule was removed; dependency-cruiser blocks cycles across both `src` and `server`. Madge remains an additional audit, not a substitute for that coverage.

## Architecture Rules

Dependency-cruiser blocks:

- circular dependencies
- `src/domain` importing React, MUI, framer-motion, app, pages, widgets, or feature UI
- `src/shared` importing pages or widgets
- `src/companion` importing assistant code or app store
- assistant engine/features importing companion UI/store
- server importing frontend `src`
- widgets importing pages

Pages may compose features, widgets, and shared UI. Widgets may compose features and shared UI.

## Baselines

No broad dead-code or architecture baseline should be added silently. If Knip or dependency-cruiser reports legacy findings that cannot be fixed in the same task, document the ignored paths here with the reason and a cleanup owner/date.

Current baseline:

- The last delivered local ESLint run had 0 warnings and 0 errors, including server coverage. The earlier 65-warning baseline was cleaned up; it is not an accepted warning allowance.
- Knip no longer carries a legacy unused-file list. `knip.json` keeps only `vite-env.d.ts` in `ignoreFiles` because Vite ambient declarations are not imported directly.
- Knip ignores unused export/type/duplicate-export reports for `src/**/*.ts`, `src/**/*.tsx`, and `server/**/*.mjs`. Existing public API barrels and shared domain exports need a separate cleanup pass before this can become an error-level dead-export gate.
- Knip has no dependency ignore baseline. Unused dependencies should be removed instead of hidden.

Next cleanup targets:

- Narrow Knip `ignoreIssues` from broad layer globs to exact files, then eventually remove it.
- Validate the separate Madge CLI extension-coverage follow-up without weakening the dependency-cruiser cycle gate.
