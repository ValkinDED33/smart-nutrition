import js from '@eslint/js'
import globals from 'globals'
import importPlugin from 'eslint-plugin-import'
import promise from 'eslint-plugin-promise'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import security from 'eslint-plugin-security'
import sonarjs from 'eslint-plugin-sonarjs'
import tseslint from 'typescript-eslint'
import eslintConfigPrettier from 'eslint-config-prettier'
import unusedImports from 'eslint-plugin-unused-imports'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'coverage', 'logs/**', '.codex/**', '.codex-remote-attachments/**']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      eslintConfigPrettier,
    ],
    plugins: {
      import: importPlugin,
      promise,
      security,
      sonarjs,
      'unused-imports': unusedImports,
    },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      'promise/catch-or-return': 'error',
      'promise/no-nesting': 'error',
      'promise/no-promise-in-callback': 'error',
      'promise/no-return-wrap': 'error',
      'security/detect-object-injection': 'error',
      'sonarjs/no-collapsible-if': 'error',
      'sonarjs/no-duplicate-string': 'error',
      'sonarjs/no-identical-functions': 'error',
      'unused-imports/no-unused-imports': 'error',
    },
  },
  {
    files: ['server/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: {
      ecmaVersion: 2025,
      sourceType: 'module',
      globals: globals.node,
    },
  },
  {
    files: [
      'src/domain/meal/nutrients.test.ts',
      'src/domain/meal/recipeDisplay.test.ts',
      'src/features/meal/ProductCard.libraryFeedback.test.tsx',
      'src/features/meal/RecipeLocalization.test.tsx',
      'src/features/meal/recipeNutrition.test.ts',
      'src/features/profile/SupplementRecommendationCard.test.tsx',
      'src/pages/LandingPage.accessibility.test.tsx',
      'src/pages/ProfilePage.navigation.test.tsx',
      'src/shared/ui/SharedControls.accessibility.test.tsx',
    ],
    rules: {
      'security/detect-object-injection': 'off',
    },
  },
])
