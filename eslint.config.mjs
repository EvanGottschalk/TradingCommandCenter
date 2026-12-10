import { defineConfig, globalIgnores } from 'eslint/config';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const WEB_FILES = ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'];

// Next.js rules only apply to the web app.
const scopeToWeb = (configs) => configs.map((config) => ({ ...config, files: WEB_FILES }));

export default defineConfig([
  globalIgnores([
    '**/node_modules/**',
    '**/.next/**',
    '**/dist/**',
    '**/coverage/**',
    '**/next-env.d.ts',
    'config/EXAMPLE*',
    'packages/data/drizzle/**',
  ]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...scopeToWeb(nextVitals),
  ...scopeToWeb(nextTs),
  {
    files: WEB_FILES,
    settings: { next: { rootDir: 'apps/web' } },
  },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
]);
