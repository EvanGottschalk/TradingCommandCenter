import path from 'node:path';
import type { NextConfig } from 'next';
import { loadEnvConfig } from '@next/env';

// npm workspace scripts run with cwd = apps/web, so the monorepo root is two levels up.
const monorepoRoot = path.resolve(process.cwd(), '..', '..');

// All env values live in the single root .env (see .env.example).
loadEnvConfig(monorepoRoot);

const nextConfig: NextConfig = {
  // Workspace packages ship TypeScript source; Next compiles them.
  transpilePackages: ['@tcc/config', '@tcc/core', '@tcc/data', '@tcc/node-utils'],
  turbopack: {
    root: monorepoRoot,
  },
};

export default nextConfig;
