# App Software Architecture

**Last updated:** 2026-12-17 (Plan 7: forecast accuracy)
**Source plan:** `Plans/1 - Initial Development Plan.md`

This document is the technical map of the TradingCommandCenter (TCC) codebase. Planned-but-not-built parts are marked *(planned, Phase N)*.

---

## 1. Overview

```
            ┌─────────────────────────── Browser ───────────────────────────┐
            │  apps/web (Next.js + React)                                   │
            │  Panel/workspace UI (dockview) ◄── SSE ── live prices/scores  │
            └───────────────▲───────────────────────────────────────────────┘
                            │ HTTP (API routes)
┌───────────────────────────┴──────────┐      ┌───────────────────────────────┐
│ apps/web server (Next.js route        │      │ apps/worker (Node, tsx)       │
│ handlers): reads DB/Redis,            │      │ ingestion, indicators, scores,│
│ streams SSE                           │      │ news pipeline, simulations    │
└───────────────┬───────────────────────┘      └──────────────┬────────────────┘
                │            ┌──────────────┐                 │
                ├───────────►│ Postgres +   │◄────────────────┤
                │            │ TimescaleDB  │                 │
                │            └──────────────┘                 │
                │            ┌──────────────┐                 │
                └───────────►│ Redis        │◄────────────────┘
                             │ cache/pubsub/│
                             │ BullMQ queues│
                             └──────────────┘
Shared code: config/ (@tcc/config), packages/core (@tcc/core), packages/data (@tcc/data)
```

## 2. Repository layout

| Path | Package | Purpose |
|---|---|---|
| `config/` | `@tcc/config` | **Every literal value** (project rule #1). Imported as `@tcc/config/<file>` (e.g. `@tcc/config/scoring`). `EXAMPLE - *.ts` files are reference examples from another project and are excluded from type-checking/lint. |
| `packages/core/` | `@tcc/core` | Pure math and shared types: indicators, scores, risk and forecasting. No I/O, so it runs in the worker, the browser and backtests. |
| `packages/node-utils/` | `@tcc/node-utils` | Node-only helpers for apps and scripts: `findFreePort` (port-conflict fallback) and, as its own entry point `@tcc/node-utils/logger`, the leveled server logger (Phase 8). Never imported by browser code. |
| `packages/data/` | `@tcc/data` | Database schema (Drizzle), DB client, migrations, repositories, and market data (`src/market`: provider adapters, symbol directory, candle cache, Redis key names). News storage and feed fetchers are in `src/news` (Phase 6); the forecast engine and journal store in `src/forecast` (Phase 7). |
| `apps/web/` | `@tcc/web` | Next.js 16 app (App Router, React 19, Tailwind CSS 4). |
| `apps/worker/` | `@tcc/worker` | Background worker: health API + live market data service (Phase 2). |
| `docs/dev_notes/` | — | Project documentation (this folder). |
| `scripts/reference/` | — | Dev-only Python (TA-Lib + NumPy) that generates the indicator parity fixture. Not used by the app. |
| `docker-compose.yml` | — | Local Postgres + TimescaleDB and Redis. |
| `.env.example` | — | Template for the single root `.env`. |

## 3. Tooling

| Concern | Choice | Notes |
|---|---|---|
| Package manager | **npm workspaces** | The plan said pnpm; switched because corepack on this machine has outdated signing keys. Behaves the same for our needs. |
| Language | TypeScript **6.0** (`~6.0.3`) | TS 7 (native compiler) exists, but typescript-eslint and eslint-config-next only support `<6.1`. Revisit when they catch up. |
| Shared TS settings | `tsconfig.base.json` | Strict, `noUncheckedIndexedAccess`, `moduleResolution: Bundler`, `moduleDetection: force`. Each package extends it. |
| Running TS directly | `tsx` | Worker (`tsx watch`), web launcher script, drizzle-kit config. |
| Tests | Vitest 5 (`vitest.config.ts` at root) | Picks up `packages/*/src/**/*.test.ts`, `apps/worker/src/**/*.test.ts`, `apps/web/src/lib/**/*.test.ts`, `apps/web/src/server/**/*.test.ts`, `config/**/*.test.ts`. Node environment (no DOM): browser and server logic that needs tests lives in framework-free `*-core.ts` files. |
| Lint | ESLint 9 flat config (`eslint.config.mjs`) | `@eslint/js` + typescript-eslint everywhere; Next.js rules scoped to `apps/web`. ESLint 10 exists but eslint-config-next's plugins were not yet verified against it. |
| Format | Prettier (`.prettierrc.json`) | Single quotes, trailing commas, width 100. |

### Root scripts

| Script | What it does |
|---|---|
| `npm run dev` | Web (port 18000) + worker (port 18001) together via `concurrently` |
| `npm run dev:web` / `dev:worker` | One of them |
| `npm run build` | Builds every workspace that has a build script (currently the web app) |
| `npm run test` / `test:watch` | Vitest |
| `npm run typecheck` | `tsc --noEmit` in every workspace |
| `npm run lint` | ESLint |
| `npm run format` / `format:check` | Prettier |
| `npm run check` | typecheck + lint + test |
| `npm run infra:up` / `infra:down` / `infra:logs` | Docker Compose (Postgres/Timescale + Redis) |
| `npm run db:generate` / `db:migrate` / `db:studio` | Drizzle Kit (runs in `packages/data`) |
| `npm run perf:probe [webPort workerPort]` | Times the main API routes and prints web / worker memory (Phase 8) |

## 4. Configuration and environment

- **Literal values** → `config/*.ts` (rule #1). Current files:

| File | Contents |
|---|---|
| `dev_ports.ts` | Local ports (web 18000, worker 18001, Postgres 18032, Redis 18079) and the allowed 18000–18099 range |
| `site_metadata.ts` | Title, description, OG/Twitter, viewport, robots, sitemap, PWA manifest, 404/error/loading copy |
| `theme.ts` | Base color + font tokens (expanded in Phase 1) |
| `ui_text.ts` | User-facing copy that isn't site metadata (Phase 0 placeholder page) |
| `health.ts` | Health-check paths, status values, timeouts |
| `database.ts` | Pool size, timeouts, migration paths, Redis connect timeout |
| `assets.ts` | Asset classes, the 23 built-in groups (with each group's `memberClass`), `GROUP_LIMITS` |
| `timeframes.ts` | Scalp / Intraday / Swing definitions and candle intervals |
| `scoring.ts` | 0–100 score scale and bands; components and weights per timeframe; normalization, feature, confidence, group and market parameters; `SCORE_SERVICE` cadence + Redis keys; `VALIDATION` |
| `observability.ts` | Log levels and format (`LOGGING`), inbound `RATE_LIMITS`, `TTL_CACHE`, `OUTBOUND` per-host cap, browser `POLLING`, `PERF_OVERLAY`, `PERF_TARGETS` (Phase 8) |
| `ui_config.ts`, `ui_text.ts` | UI sizes, cadences and copy for every panel (grown with each phase) |
| Others | `api_routes.ts`, `data_providers.ts`, `forecast.ts`, `indicators.ts`, `link_colors.ts`, `llm_prompts.ts`, `navigation.ts`, `news.ts`, `panels.ts`, `reactive.ts`, `risk.ts`, `shortcuts.ts`, `subjects.ts`, `workspaces.ts`, `external_links.ts` (each file's header says what it holds) |

- **Secrets / environment-specific values** → a single root **`.env`** (template: `.env.example`). It is loaded by:
  - the worker: `apps/worker/src/env.ts` (dotenv + zod validation);
  - the web app: `apps/web/next.config.ts` (`@next/env` `loadEnvConfig` on the monorepo root);
  - drizzle-kit: `packages/data/drizzle.config.ts`;
  - Docker Compose (reads `.env` automatically).
- **Ports:** the web app is started through `apps/web/scripts/next.ts`, which reads `DEV_PORTS.web` (override with `PORT`). The worker reads `WORKER_PORT`, defaulting to `DEV_PORTS.worker`. Both treat that number as a **starting point**: if the port is taken, they add `DEV_PORT_STEP` (10) and try again within 18000–18099 (`findFreePort` in `@tcc/node-utils`), and log the port they ended up on. Docker ports are not auto-shifted, because `DATABASE_URL`/`REDIS_URL` must match them. On a conflict, bump `TCC_POSTGRES_PORT`/`TCC_REDIS_PORT` and the URLs in `.env` by 10.

## 5. Web app (`apps/web`)

- Next.js 16 App Router under `src/app`, with Turbopack. `transpilePackages: ['@tcc/config', '@tcc/core', '@tcc/data', '@tcc/node-utils']` because workspace packages ship TypeScript source.
- **Every API route** except `/api/health` and `/api/stream` is wrapped by `withRoute(name, 'compute' | 'read', handler)` (`src/server/route.ts`): per-client rate limit (429 + `Retry-After`, code `rateLimited`), request timing at `debug` (slow ones at `warn`) and unexpected throws → `500 { code: 'internal', requestId }`. Memoized routes use `src/server/ttl-cache.ts` (per-entry TTL, LRU cap). See `Features/8 - Observability & Performance.md`.
- **Env loading:** `scripts/next.ts` (the `dev`/`start` launcher) loads the monorepo-root `.env` before spawning Next, so API routes see `DATABASE_URL` etc. (Next resets `process.env` to its own startup snapshot, so loading only in `next.config.ts` is not enough at runtime.)
- **Theme plumbing:** `src/lib/theme-vars.ts` converts `config/theme.ts` (plus panel sizes from `ui_config.ts`) into CSS custom properties (`--tcc-color-*`, `--tcc-font-*`, `--tcc-dock-*`), emitted as a `:root {}` `<style>` in `layout.tsx` so popped-out panel windows get them too. Components use `themeColor()` / `themeFont()`; `globals.css` only references the variables (including the dockview `--dv-*` overrides). No colors are hardcoded.
- **Server DB access:** `src/server/db.ts` keeps one postgres.js pool per process (on `globalThis`, survives hot reload) and the single local user's id. Returns null when `DATABASE_URL` is unset → API answers 503 → the client falls back to localStorage.
- **Routes:**

| Route | File | Notes |
|---|---|---|
| `/` | `src/app/page.tsx` | Redirects to `/analysis` (`DEFAULT_SECTION_HREF`) |
| `/analysis`, `/settings` | `src/app/(shell)/…` | Inside the app shell (left rail + modals) |
| `/api/workspaces` | `src/app/api/workspaces/route.ts` | GET `?section=` → `{ workspaces }`; PUT `{ section, workspaces }` replaces the set |
| `/api/preferences` | `src/app/api/preferences/route.ts` | GET → `{ preferences }`; PUT saves shortcut overrides + current workspaces |
| `/popout.html` | `public/popout.html` | Empty host page for popped-out panels |
| `/api/candles` | `src/app/api/candles/route.ts` | Candle history (cached in Postgres, filled from the provider) |
| `/api/assets/search` | `src/app/api/assets/search/route.ts` | Provider symbol search for the subject picker |
| `/api/stream` | `src/app/api/stream/route.ts` | SSE live trades + feed status, via `src/server/live-hub.ts` (one Redis subscriber per server) |
| `/api/scores` | `src/app/api/scores/route.ts` | Latest score snapshots from Redis (`?timeframes=`); `status` ok / waiting / noRedis |
| `/api/groups` | `src/app/api/groups/route.ts` | GET merged groups; POST / PUT / DELETE edits and custom groups; publishes `tcc:groups:changed` |
| `/api/derivatives` | `src/app/api/derivatives/route.ts` | OKX funding / OI / basis / liquidations for a crypto asset (`?symbol=&interval=`), cached 30s |
| `/api/risk` | `src/app/api/risk/route.ts` | One asset's risk report (`?symbol=&timeframe=`): GARCH volatility, expected move, VaR/CVaR, benchmarks, performance; memoized 60s (`src/server/ttl-cache.ts`) |
| `/api/correlation` | `src/app/api/correlation/route.ts` | Correlation matrix + rolling average for a group (`?group=`) or the market basket (`?timeframe=&window=`); memoized 60s |
| `/api/health` | `src/app/api/health/route.ts` | `{ service, status, time, memory: { rssMb, heapUsedMb } }` |
| `/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest` | `robots.ts`, `sitemap.ts`, `manifest.ts` | From `site_metadata.ts`. Robots disallow everything while TCC is private. |
| 404 / error / loading | `not-found.tsx`, `error.tsx`, `loading.tsx` | Copy from `site_metadata.ts` |

- **Panel system (Phase 1):** app shell, dockview panel system, workspaces, link-color bus and shortcut layer. Code map and design: `Features/1 - Panel & Workspace System.md` §4.
- **Market data (Phase 2):** `src/server/market.ts` (shared `MarketDirectory`), `src/lib/market/*` (history fetch, shared browser stream, search, formatting), Price Chart body in `src/components/panels/bodies/`. Design: `Features/2 - Market Data & Price Chart.md`.
- **Technical analysis (Phase 3):** `src/lib/market/candle-feed.ts` (history + live bars for any panel), `overlays.ts` + `chart-plots.ts` (chart indicators), `TechnicalSentimentBody.tsx`. Design: `Features/3 - Technical Analysis.md`.
- **Scores & groups (Phase 4):** `src/lib/scores/` (shared 15s poll of `/api/scores`; `useSubjectScore` with a browser fallback), `src/lib/groups/store.ts`, the six score panel bodies + `components/scores/parts.tsx`, `components/shell/GroupEditor.tsx`. Design: `Features/4 - Scores & Groups.md`.
- **News & Surge Mode (Phase 6):** `src/lib/news/store.ts` (one shared poll of `/api/news` while any news panel is visible; `useCalendar` for `/api/calendar`), `components/news/parts.tsx`, and the four news panel bodies. Design: `Features/6 - News & Surge Mode.md`.
- **Risk toolkit (Phase 5):** `src/lib/risk/api.ts` (polls `/api/risk` and `/api/correlation` every 60s while visible), `RiskSizerBody.tsx` (sizing runs in the browser), `CorrelationMatrixBody.tsx`. Design: `Features/5 - Risk Toolkit.md`.
- **Forecast Tool (Phase 7):** `/api/forecast`, `/api/forecast/journal`, `/api/forecast/calibration`; `src/lib/forecast/api.ts` (`useForecast`, `useCalibration`, `useCalibrationHistory`, `useJournal`) and `links.ts` (a zustand store where Forecast panels publish levels and stops for linked charts and sizers, and receive *Pick* clicks); `components/forecast/charts.tsx`; `ForecastBody.tsx`, `ForecastJournalBody.tsx`. Design: `Features/7 - Forecast Tool.md`.

- **Polish & hardening (Phase 8):** `src/lib/poll.ts` + `poll-core.ts` (one shared, visibility-aware, backing-off poll per URL for forecast, risk, correlation, derivatives, calendar and journal), shared candle feeds in `lib/market/candle-feed.ts`, `components/panels/PanelErrorBoundary.tsx`, `components/shell/ConnectionBanner.tsx` and `PerfOverlay.tsx` (`lib/perf.ts`), the reworked `CommandPalette.tsx` (`lib/palette/rank.ts`), and `src/server/route.ts`, `rate-limit-core.ts`, `ttl-cache-core.ts`. Design: `Features/8 - Observability & Performance.md`.

## 6. Worker (`apps/worker`)

- `src/index.ts`: a `node:http` server with `GET /health`. It returns `{ service, status, time, dependencies: { database, redis }, feeds: { <venue>: connected }, memory: { rssMb, heapUsedMb } }`, with HTTP 503 if any dependency is down. Starts the live market service when `REDIS_URL` is set.
- **Logging:** services log through `createLogger(scope)` from `@tcc/node-utils/logger` (`LOG_LEVEL`, default `info`; JSON lines when `NODE_ENV=production`). CLI scripts print plain text.
- `src/health.ts`: dependency checks with timeouts. A check reports `not_configured` (instead of failing) when its URL is missing. `summarizeHealth()` gives `ok` / `degraded` / `down`.
- `src/env.ts`: loads and validates env (incl. optional `ALPACA_API_KEY` / `ALPACA_API_SECRET`).
- `src/market/` (Phase 2): `LiveMarketService` streams the symbols browsers watch (Redis `tcc:md:want:*` keys) from Coinbase/Alpaca WebSockets, publishes 250ms trade batches to `tcc:md:trades:<SYM>`, and saves closed 1m bars. See `Features/2 - Market Data & Price Chart.md`.
- `src/scores/` (Phase 4): `ScoreService` recomputes every timeframe on its own cadence (60s / 5m / 15m) via `ScoreEngine`, writes snapshots to Redis (`tcc:scores:<tf>`), publishes `tcc:scores:updated`, upserts history into `scores`, and reruns at once on `tcc:groups:changed`. `/health` reports each timeframe's last run. `src/scripts/validate-scores.ts` = `npm run report:scores`.
- `src/news/` (Phase 6):
  - `NewsService` polls the RSS sources (and Google News search in Surge Mode), clusters and scores stories, stores them in `news_items`, publishes the feed to Redis `tcc:news:feed` every 30s, and gives the score engine its news input (`NewsProvider`).
  - `SurgeService` watches the bellwethers' 1m candles, opens and ends surges (`surge_events`), turns on Surge Mode and attributes Event Cards.
  - `LlmScorer` (optional, `ANTHROPIC_API_KEY`) scores and attributes with a $5/day cap.
  - `/health` reports surge state. `POST /dev/surge` (non-production only) runs `npm run surge:simulate`.
  - See `Features/6 - News & Surge Mode.md`.
- `src/forecast/journal-service.ts` (Phase 7): `ForecastJournalService` resolves open journal entries every 5 minutes (1m bars for horizons ≤ 24h) and reports in `/health` as `forecastJournal`. `npm run report:forecast` (`src/scripts/forecast-calibration.ts`) runs the calibration harness and saves the report (keeping the newest 60).
  - `src/forecast/calibration-scheduler.ts` (Plan 7) runs that script daily in a low-priority child process, reported in `/health` as `calibration`.
  - `npm run experiment:forecast` (`src/scripts/forecast-experiment.ts`) judges model changes on a time holdout.
  - See `Features/7 - Forecast Tool.md`.
- Background work runs as in-process timers rather than BullMQ: one worker process is enough at this scale. Forecasts themselves are computed in the web route (60s cache, under 1s), not queued here. The full job table is in the plan, §8.

## 7. Database (`packages/data`)

Postgres 17 + TimescaleDB (Docker image `timescale/timescaledb:latest-pg17`). Drizzle ORM with the `postgres` (postgres.js) driver.

**Schema v1** (`src/schema.ts`):

| Table | Purpose |
|---|---|
| `users` | Single user for now; multi-user ready |
| `user_preferences` | Shortcut overrides, current workspace per section, theme |
| `assets` | Asset registry (`symbol` + `asset_class` unique; price-of-record venue) |
| `asset_groups` | The user's edited copies of built-in groups (`slug` = built-in id) and custom groups (`custom-…`): `name`, `symbols text[]`, `hidden`. Built-ins themselves live in config |
| `scores` | Score history: `subject` (`asset:BTC`, `group:defi`, `composite:crypto`, `market`), `timeframe`, bar `ts`, score, confidence, components (jsonb), price; **hypertable** on `ts` |
| `workspaces` | Saved panel layouts: dockview layout JSON (null = built-in not yet opened) + derived `PanelInstance[]`, sort order (Alt+Shift+N), built-in key, `hidden` |
| `candles` | OHLCV per asset + venue + interval (`1m`…`1d`); PK `(asset_id, venue, interval, ts)`; **TimescaleDB hypertable** on `ts`. A cache of provider history plus live 1m bars from the worker |

**Migrations** (`packages/data/drizzle/`):
- `0000_*.sql`: generated from the schema.
- `0001_timescale_hypertable.sql`: custom; enabled TimescaleDB and made the (since dropped) `candles_1m` a hypertable.
- `0002_*.sql`: workspace `hidden` column; `layout` and `saved_at` nullable.
- `0003_candles_table.sql`, `0004_drop_candles_1m.sql`, `0005_candles_hypertable.sql` (custom): the per-interval `candles` hypertable replaces `candles_1m`. (Split in steps so drizzle-kit didn't prompt about a rename.)
- `0006_group_symbols.sql` (groups `symbols` + `hidden`; `asset_group_members` dropped), `0007_scores_table.sql`, `0008_scores_hypertable.sql` (custom).

**Repositories** (`src/repositories.ts`, used by the web API): `ensureLocalUser`, `listWorkspaces`, `replaceWorkspaces` (transactional replace-set per user + section), `getPreferences`, `savePreferences`.

Generate new migrations with `npm run db:generate`. Apply them with `npm run db:migrate` (needs Docker running and `.env` filled).

Market data access (`src/market/candle-store.ts`): `ensureAsset`, `readCandles`, `upsertCandles`, `loadHistory` (cache-then-provider). Continuous aggregates were dropped from the plan (see the Phase 2 feature doc §4.1).

Phase 4: `src/groups.ts` (merge built-ins with edits, CRUD), `src/score-store.ts` (score history), `src/scoring-engine.ts` (load candles + derivatives, compute snapshots), `src/derivatives/okx.ts` (OKX public API). `src/market/http.ts` paces requests per venue and retries 429/5xx with backoff. `MarketDirectory.resolve` keeps built-in group members in their group's asset class.

Phase 5: `src/risk-engine.ts` loads candles (asset + benchmarks, or every group member) and builds the `/api/risk` and `/api/correlation` responses with `@tcc/core`'s risk module.

Phase 6:
- Tables `news_items` (one row per story, with its tags, scope, impact and LLM view in jsonb; 72h retention) and `surge_events` (surge + Event Card in jsonb). Migration `0009_news_tables.sql`.
- `src/news/store.ts` holds the repositories. `src/news/feeds.ts` fetches and parses RSS/Atom feeds and the Forex Factory calendar.
- `scoring-engine.ts` accepts a `NewsProvider`.

Phase 7:
- Tables `forecast_journal` (saved forecasts per user: request, headline and blend in jsonb; status, expiry, outcome) and `forecast_calibrations` (calibration reports in jsonb). Migration `0010_groovy_absorbing_man.sql`.
- `src/forecast/store.ts` holds the repositories. `src/forecast/engine.ts` loads bars and builds the `/api/forecast` response with `@tcc/core`'s `forecast()`.

## 8. Shared math (`packages/core`)

- `src/types.ts`: `Subject` (market / group / asset), `Candle`, `ScoreReading`, `TimeframeId`.
- `src/score.ts`: `clampScore`, `scoreBand` (label band from `SCORE_LABEL_BANDS`), `signedToScore` (maps a −1…1 signal onto 0–100). Unit-tested in `score.test.ts`.
- `src/candles.ts` (Phase 2): `bucketStart`, `aggregateCandles`, `applyTradeBatch` (shared by the worker's 1m bars and the chart's live bar), `mergeCandles`, `TradeBatch` type.
- `src/indicators/` (Phase 3): the TA library, TA-Lib-parity tested against `__fixtures__/reference.json` (generated by `scripts/reference/generate_indicator_fixtures.py`, Python + TA-Lib, dev only).
- `src/technical.ts` (Phase 3): Technical Sentiment readings (`technicalSnapshot`, `technicalSentiment`). See `Features/3 - Technical Analysis.md`.
- `src/scoring/` (Phase 4): causal score series for assets, groups and the market, the snapshot builder and the validation statistics. See `Features/4 - Scores & Groups.md`.
- `src/risk/` (Phase 5): normal distribution helpers and seeded RNG, GARCH(1,1) fit/forecast and `expectedMove()` (also used by the score snapshot), VaR/CVaR (historical, parametric, filtered historical), correlation/beta/Sharpe/Sortino/drawdown/Kelly, position sizing, and `riskReport()`. See `Features/5 - Risk Toolkit.md`.
- `src/forecast/` (Phase 7): horizon → interval and session step grids, the fit (seasonality, GARCH, Student-t ν), four models (closed-form, Monte Carlo, FHS, analogs), the blend and confidence, outcome resolution, the calibration harness (Brier, base rate, reliability), and the accuracy experiment (`experiment.ts`: time split, offline re-blend, cluster-bootstrapped paired Brier, decision rule; Plan 7). Entry point `forecast()`. See `Features/7 - Forecast Tool.md`.

## 9. Local development

1. `cp .env.example .env` and adjust if needed.
2. Start Docker Desktop, then `npm run infra:up`.
3. `npm run db:migrate`.
4. `npm run dev`. Web on http://localhost:18000, worker health on http://localhost:18001/health.

Without Docker the app still runs: charts load history straight from the provider, workspaces save to the browser ("Local only"), and the live badge shows *Live feed offline*. Live prices need Redis + the worker.

If port 18000 or 18001 is taken, nothing needs doing: the app moves to 18010 / 18011 (and so on) automatically and logs where it went.
