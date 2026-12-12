// ESLint flat config (Stage 0 skeleton).
// NOTE: eslint itself is NOT installed yet (host disk full - see
// docs/contract-requests.md CR-006). Current workspace "lint" = tsc --noEmit
// per package. Wire this config up when eslint is added as a devDependency.
export default [
  {
    ignores: ['**/node_modules/**', '**/dist/**', '**/out/**'],
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
    },
    rules: {
      'no-unused-vars': 'warn',
      'no-undef': 'off',
    },
  },
];
