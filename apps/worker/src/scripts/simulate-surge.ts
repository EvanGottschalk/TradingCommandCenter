// Simulate a sharp bellwether move through the real Surge Mode flow (dev only).
//   npm run surge:simulate -w @tcc/worker -- BTC -0.03              (with a planted, labelled cause)
//   npm run surge:simulate -w @tcc/worker -- BTC -0.03 --no-cause   (the move alone)
//   npm run surge:simulate -w @tcc/worker -- ETH 0.04 "Your own headline"
// Sends POST SURGE.devPath to the running worker (WORKER_PORT, default DEV_PORTS.worker).
import { DEV_PORTS } from '@tcc/config/dev_ports';
import { BELLWETHERS, SURGE } from '@tcc/config/reactive';

const args = process.argv.slice(2);
const noCause = args.includes('--no-cause');
const [symbol = BELLWETHERS[0]!.symbol, moveArg, headline] = args.filter((a) => a !== '--no-cause');
const move = moveArg === undefined ? SURGE.defaultSimulatedMove : Number(moveArg);
const port = Number(process.env.WORKER_PORT) || DEV_PORTS.worker;
const params = new URLSearchParams({ symbol, move: String(move) });
if (noCause) params.set('cause', 'none');
else if (headline) params.set('headline', headline);
const url = `http://localhost:${port}${SURGE.devPath}?${params.toString()}`;

const res = await fetch(url, { method: 'POST' }).catch((err: unknown) => {
  console.error(`Could not reach the worker at ${url}: ${String(err)}`);
  process.exit(1);
});
const body: unknown = await res.json().catch(() => null);
console.log(JSON.stringify(body, null, 2));
process.exit(res.ok ? 0 : 1);
