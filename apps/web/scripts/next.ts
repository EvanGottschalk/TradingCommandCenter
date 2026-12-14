// Starts `next dev` / `next start` on the port from config/dev_ports.ts (or PORT, if set).
// If that port is taken, it moves up by DEV_PORT_STEP (10) until it finds a free one in 18000–18099.
import { spawn } from 'node:child_process';
import path from 'node:path';
import nextEnv from '@next/env'; // CommonJS: no named ESM exports
import { DEV_PORTS } from '@tcc/config/dev_ports';
import { findFreePort } from '@tcc/node-utils';

// Load the monorepo-root .env here so the Next process inherits it. (Next resets process.env to
// its own startup snapshot, so values loaded only inside next.config.ts don't reach route handlers.)
nextEnv.loadEnvConfig(path.resolve(process.cwd(), '..', '..'), process.argv[2] !== 'start');

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const requested = Number(process.env.PORT ?? DEV_PORTS.web);
const port = await findFreePort(requested);

if (port !== requested) {
  console.log(`[web] port ${requested} is in use; using ${port} instead`);
}

const child = spawn('next', [mode, '--port', String(port)], { stdio: 'inherit', shell: true });

const forward = (signal: NodeJS.Signals) => () => child.kill(signal);
process.on('SIGINT', forward('SIGINT'));
process.on('SIGTERM', forward('SIGTERM'));
child.on('exit', (code) => process.exit(code ?? 0));
