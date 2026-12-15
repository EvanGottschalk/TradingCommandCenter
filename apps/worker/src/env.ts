import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import { DEV_PORTS } from '@tcc/config/dev_ports';

// Load the monorepo-root .env (this file lives in apps/worker/src).
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

/** Optional string: blank in .env counts as unset. */
const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const EnvSchema = z.object({
  DATABASE_URL: optionalString,
  REDIS_URL: optionalString,
  WORKER_PORT: z.coerce.number().int().positive().default(DEV_PORTS.worker),
  // Optional: US equities live feed (Alpaca). Crypto (Coinbase) needs no key.
  ALPACA_API_KEY: optionalString,
  ALPACA_API_SECRET: optionalString,
  // Optional: LLM news scoring and surge attribution (rules are used without it).
  ANTHROPIC_API_KEY: optionalString,
  NODE_ENV: optionalString,
});

export type WorkerEnv = z.infer<typeof EnvSchema>;

export const env: WorkerEnv = EnvSchema.parse(process.env);
