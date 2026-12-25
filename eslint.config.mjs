import js from '@eslint/js';
import next from 'eslint-config-next/core-web-vitals';
import tseslint from 'typescript-eslint';

const web = ['apps/web/**/*.{ts,tsx}'];

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.next/**', '**/generated/**', '**/next-env.d.ts', '.data/**', '.impeccable/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...next.map((config) => ({ ...config, files: web, settings: { ...config.settings, next: { rootDir: 'apps/web' }, react: { version: '19' } } })),
  // Three.js obyektləri və DOM hər kadrda birbaşa dəyişdirilir, bu qayda orada tətbiq olunmur.
  { files: ['apps/web/components/stage/**'], rules: { 'react-hooks/immutability': 'off' } },
  { files: ['**/*.mjs'], languageOptions: { globals: { fetch: 'readonly', AbortSignal: 'readonly', process: 'readonly', console: 'readonly', URL: 'readonly', setInterval: 'readonly', setTimeout: 'readonly' } } },
);
