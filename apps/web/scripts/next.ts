// Starts `next dev` / `next start` on the port from config/dev_ports.ts (overridable with PORT),
// so the port isn't hardcoded in package.json.
import { spawn } from 'node:child_process';
import { DEV_PORTS } from '@tcc/config/dev_ports';

const mode = process.argv[2] === 'start' ? 'start' : 'dev';
const port = process.env.PORT ?? String(DEV_PORTS.web);

const child = spawn('next', [mode, '--port', port], { stdio: 'inherit', shell: true });

const forward = (signal: NodeJS.Signals) => () => child.kill(signal);
process.on('SIGINT', forward('SIGINT'));
process.on('SIGTERM', forward('SIGTERM'));
child.on('exit', (code) => process.exit(code ?? 0));
