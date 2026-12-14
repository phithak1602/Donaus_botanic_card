import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

export default tseslint.config(
  {
    ignores: [
      'handoff/**',
      '**/dist/**',
      '**/node_modules/**',
      'frontend/public/**',
      'visual-report/**',
      'test-results/**',
      'playwright-report/**',
      'frontend/dev-dist/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Node scripts (build, tools, pm2 config); tools that drive a browser page also use `document` inside page.evaluate
    files: ['**/*.{mjs,cjs}'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', __dirname: 'readonly', module: 'writable', require: 'readonly' },
    },
  },
  { files: ['tools/**/*.mjs', 'e2e/**/*.mjs'], languageOptions: { globals: { document: 'readonly', window: 'readonly' } } },
  {
    files: ['frontend/src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'off',
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-empty': ['error', { allowEmptyCatch: false }],
    },
  },
);
