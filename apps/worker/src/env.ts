import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { z } from 'zod';
import { DEV_PORTS } from '@tcc/config/dev_ports';

// Load the monorepo-root .env (this file lives in apps/worker/src).
loadEnv({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

const EnvSchema = z.object({
  DATABASE_URL: optionalUrl,
  REDIS_URL: optionalUrl,
  WORKER_PORT: z.coerce.number().int().positive().default(DEV_PORTS.worker),
});

export type WorkerEnv = z.infer<typeof EnvSchema>;

export const env: WorkerEnv = EnvSchema.parse(process.env);
