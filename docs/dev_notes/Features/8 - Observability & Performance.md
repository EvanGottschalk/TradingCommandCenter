# 8 - Observability & Performance (perf overlay, polling, rate limits, logging, crash isolation)

**Status:** Built in Phase 8 (2026-12-16). Design and measurements: `Plans/6 - Phase 8 Polish & Hardening Design.md`.

---

## 1. What it is

The cross-cutting machinery that keeps a workspace with many live panels fast and stable, and that shows what it is doing:

- a **perf overlay** and a **stress workspace** to measure the browser, plus a **probe** script for the servers;
- **one polling hook** for every panel that polls an API route;
- **crash isolation** per panel, **error / stale / offline states** with Retry;
- **inbound rate limits**, an **outbound per-host cap** and a fixed **memo cache** on the server;
- a **leveled logger** for the worker, the data package and the API routes;
- the reworked **command palette** (ranking, full asset search, recents, actions).

## 2. For the user

- **Perf overlay:** add `?perf=1` to the URL, or run *Toggle performance overlay* from the palette (Ctrl+K). It shows median fps and p95 frame time, long tasks per minute, JS heap, panels (visible / open), live symbols, shared candle feeds, requests per minute, live batches per second and the top routes. Values that miss a target (`PERF_TARGETS`) turn red.
- **Stress test:** palette → *Open perf stress workspace (16 panels)* creates a 4×4 workspace (charts, scores, news, risk, forecast, correlation) in the current section and turns the overlay on. It is a normal user workspace: delete it from the Workspace menu when done.
- **A panel crashes:** only that panel shows *This panel hit an error* with **Reload panel**. The rest keeps working.
- **A request fails:** the panel says why (including *Could not reach the TCC server* or *Too many requests*) and offers **Retry**. If it had data, the data stays on screen with *Showing the last good data; retrying…*.
- **The server is unreachable:** a banner at the top says data is paused. It goes away on its own when requests succeed again.
- **Palette (Ctrl+K):**
  - Results are ranked: exact > prefix > word start > anywhere > letters in order, with the matched letters highlighted.
  - Assets come from the whole asset directory, not only the quick picks; names are searchable (*bitcoin* finds BTC).
  - An empty palette shows your recent items.
  - Actions: Forecast {asset}, settings, keyboard shortcuts, reset workspace, maximize, full screen, undo / redo, and the perf tools. Each shows its shortcut if it has one.

## 3. How it works

### Browser
| Piece | File | Notes |
|---|---|---|
| Perf sampler | `lib/perf.ts` | Ref-counted: a rAF frame-delta loop, a `longtask` observer and a `fetch` wrapper counting requests by path. Samples every `PERF_OVERLAY.sampleMs`; history on `window.__tccPerf` (`samples`, `latest()`). |
| Overlay | `components/shell/PerfOverlay.tsx` | Opened by `?perf=1` or `useUiStore.perfOpen`. |
| Polling | `lib/poll-core.ts`, `lib/poll.ts` | `PollHub`: one entry per URL, shortest requested period, paused while hidden, backoff ×2 per failure to `POLLING.maxBackoffMs`, last good data kept as `stale`, data kept `POLLING.keepMs` after the last subscriber. `usePoll(url, everyMs, enabled)`, `refreshPoll(url)` after mutations, `useOffline()`, `noteNetwork(failed)` for the scores / news stores. |
| Shared candle feeds | `lib/market/candle-feed.ts` | One history load and one trade subscription per symbol\|interval for all charts and panels; lingers `PRICE_CHART.feedLingerMs`. |
| Crash isolation | `components/panels/PanelErrorBoundary.tsx` | Wraps every body in `PanelBody`. |
| States | `components/scores/parts.tsx` (`Message retry`, `StaleNote`), `components/shell/ConnectionBanner.tsx` | Banner after `POLLING.offlineAfterFailures` consecutive network failures. |
| Palette | `components/shell/CommandPalette.tsx`, `lib/palette/rank.ts` | Recents in `localStorage` (`tcc:paletteRecent`). A typed ticker matching nothing known ranks at `COMMAND_PALETTE.typedGuessScore`, below all real matches. |

### Server
| Piece | File | Notes |
|---|---|---|
| Route wrapper | `apps/web/src/server/route.ts` | `withRoute(name, 'compute' \| 'read', handler)`: rate limit, timing log (debug; warn when slow), unexpected throw → `500 { code: 'internal', requestId }`. Every API route except health and the SSE stream. |
| Rate limiter | `server/rate-limit-core.ts` | Token bucket per client (`x-forwarded-for`, else `local`) and class. `RATE_LIMITS`: compute 60/min burst 20, read 600/min burst 120 → `429` + `Retry-After` + `rateLimited`. |
| Memo cache | `server/ttl-cache.ts`, `ttl-cache-core.ts` | Per-entry TTL, LRU cap `TTL_CACHE.maxEntries`, pending computations shared and never evicted, failures not cached. |
| Outbound cap | `packages/data/src/host-gate.ts` | `OUTBOUND.maxConcurrentPerHost` in-flight requests per host; used by `getJson` (which also paces and retries) and the news / calendar fetch. |
| Logger | `packages/node-utils/src/logger.ts` (`@tcc/node-utils/logger`) | `createLogger(scope)`; `LOG_LEVEL` = `debug \| info \| warn \| error` (default `info`); text in dev (`22:28:07 WARN  [api] rate limited route=risk`), JSON lines when `NODE_ENV=production`. CLI scripts keep plain console output. |
| Memory in health | `/api/health`, worker `/health` | Both report `memory { rssMb, heapUsedMb }`. |
| Probe | `npm run perf:probe [webPort workerPort]` | Times the main routes (p50 / p95, first call) and prints memory as a Markdown table. |

## 4. Config and env
- `config/observability.ts`: `LOGGING`, `RATE_LIMITS`, `TTL_CACHE`, `OUTBOUND`, `POLLING`, `PERF_OVERLAY`, `PERF_TARGETS`.
- `config/workspaces.ts`: `PERF_STRESS_WORKSPACE`.
- `config/ui_config.ts`: `COMMAND_PALETTE` (`perSection`, `recentCount`, `searchDebounceMs`, `typedGuessScore`), `PRICE_CHART.feedLingerMs`.
- `config/ui_text.ts`: `PERF_TEXT`, `FETCH_STATE_TEXT`, `PANEL_ERROR_TEXT`, `COMMAND_PALETTE_TEXT`.
- `config/api_routes.ts`: error codes `rateLimited`, `internal`.
- **Env:** `LOG_LEVEL` (optional), in `.env.example`.

## 5. Targets and results
Targets are in Plan 6 §2; the baseline and the post-fix re-measure are in Plan 6 §8.

## 6. Tests
`server/ttl-cache-core.test.ts`, `server/rate-limit-core.test.ts`, `lib/poll-core.test.ts` (fake timers: sharing, period, hidden pause, backoff, stale, keep / drop, refresh, offline count), `lib/palette/rank.test.ts`, `packages/node-utils/src/logger.test.ts`, `packages/data/src/host-gate.test.ts`.

## 7. Known limits
- The rate limiter and caches are per process and in memory (fine for the local-first single-user app; a multi-instance deployment would need Redis).
- No remote error reporting; browser errors stay in the console.
- Chrome throttles timers in background tabs, so perf samples taken while the tab is hidden are not frame measurements (the sampler keeps recording; read only foreground samples).
