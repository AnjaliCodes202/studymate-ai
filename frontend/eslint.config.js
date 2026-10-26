import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

// FE-9: this configuration existed but had never run. Three things were wrong,
// and only the first was recorded in the register:
//
//   1. It imports `eslint/config`, a subpath ESLint 8.57 does not export, so the
//      run died before reading a single file. ESLint is now 9.x, which is what
//      this file was written for.
//   2. It asked for `reactHooks.configs.flat.recommended`, a shape no released
//      version of that plugin has. v5 exposes the flat config as
//      `recommended-latest`.
//   3. Nothing taught `no-unused-vars` about JSX, so every component referenced
//      only in markup — `Routes`, `Link`, `Sidebar` — was reported as an unused
//      import. That is roughly sixty false positives, which is not linting.
//      `react/jsx-uses-vars` is what marks a JSX-referenced binding as used.
//
// `jsx-uses-react` is deliberately *not* enabled: this project builds with the
// automatic JSX runtime, where `import React` really is unused.

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      reactHooks.configs['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    plugins: { react },
    rules: {
      // The single rule from eslint-plugin-react this project needs. The plugin's
      // full recommended set is not adopted: it would introduce a large batch of
      // stylistic findings that FE-9 is not the item to resolve.
      'react/jsx-uses-vars': 'error',
    },
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
  },
  {
    // Node-context files. These were being linted as browser code, so `require`
    // in the Tailwind config and `process` in the verification suites were
    // reported as undefined globals. Describing where they actually run is not a
    // relaxation of any rule.
    files: ['*.config.js', 'test_*.js'],
    languageOptions: {
      globals: globals.node,
    },
  },
])
