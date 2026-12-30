import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  {
    rules: {
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
      'no-empty': ['error', { allowEmptyCatch: true }],
    },
  },
  { files: ['src/app/**', 'src/main.js', 'tests/e2e/**'], languageOptions: { globals: globals.browser } },
  { files: ['tests/e2e/**'], languageOptions: { globals: { sd: 'readonly', written: 'readonly' } } },
  // src/core must stay free of the DOM and of the app
  {
    files: ['src/core/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['**/app/**'] }] },
  },
  { files: ['*.config.js', 'tests/**'], languageOptions: { globals: globals.node } },
];
