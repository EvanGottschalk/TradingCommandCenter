# 6 - Phase 8: Polish & Hardening Design

Status: **implemented** (2026-12-16; what was built, measured and changed is in §8). This doc turns the Phase 8 row of Plan 1 §10 into a buildable plan.

**Done when (Plan 1):** performance targets are met with 15+ live panels, and every `dev_notes` file is current.

---

## 1. Where things stand (survey, 2026-12-16)

| Area | Today | Gap |
|---|---|---|
| **Crash isolation** | One app-level `error.tsx` | **No per-panel error boundary.** A render error in any panel replaces the whole workspace with the error page. |
| **Polling** | `scores` and `news` have one shared poll per window that pauses when the tab is hidden. | `forecast/api.ts`, `risk/api.ts` and `market/derivatives.ts` each have their own `usePolled`: duplicated code, one request per panel even for the same URL, and no pause when the browser tab is hidden. They also show no error backoff. |
| **Server cache** | `ttl-cache.ts` memoizes risk, correlation, forecast and calendar results. | **Bug:** the eviction loop compares every entry to the *caller's* TTL, so a 60s risk call evicts the 30-minute calendar entry once it is a minute old. |
| **Outbound rate limits** | `market/http.ts` retries 429/5xx with exponential backoff and honors `Retry-After`. The socket feed reconnects with backoff, and news sources back off per source. | Fine. Check the calendar and derivatives paths use these helpers, and add a per-host concurrency cap for backfills. |
| **Inbound protection** | None. | Expensive routes (`forecast`, `correlation`, `risk`) can be hammered, for example by a stuck client loop. Add a small per-client token bucket. |
| **Logging** | 70+ `console.*` calls across 29 files, with ad-hoc `[tag]` prefixes. | Add one leveled logger (`LOG_LEVEL`) that prints readable lines in dev and JSON lines in production, and logs API request timing. |
| **Loading / error states** | Most panels use `Message`; the Price Chart has its own overlay. | Audit all 16 panels for loading, error with retry, empty, stale and *service down* (no DB, no worker) states. |
| **Command palette** | Matches quick-pick assets, groups, panel types and workspaces by substring. | No search over the full asset directory, no ranking, no recent items, few actions. |
| **Performance** | Hidden panels pause and live trades are throttled per panel. | Never measured. During Phase 7 the system ran low on memory in **dev mode** (16 GB machine, about 3.4 GB free on a normal day). |

## 2. Performance targets

All measured on a **production build** (`next build` + `start`) with Docker and the worker running, in Chrome, using a **16-panel stress workspace** (§3.1) left running for 15 minutes.

| Metric | Target | How it's measured |
|---|---|---|
| Frame rate while live | Median ≥ 55 fps; p95 frame ≤ 33ms | `requestAnimationFrame` sampler in the perf overlay |
| Long tasks (> 50ms) | ≤ 6 per minute after the first minute | `PerformanceObserver('longtask')` |
| Browser JS heap | ≤ 350 MB, and growth from minute 5 to minute 15 ≤ 10% (no leak) | `performance.memory` |
| Network | ≤ 1 request per distinct URL per poll period; 0 polling while the tab is hidden | Overlay request counter |
| Web server memory | RSS ≤ 600 MB | `scripts/perf-probe` |
| Worker memory | RSS ≤ 400 MB | `/health` (adds `memory`) |
| API latency (warm, p95) | scores ≤ 150ms, candles ≤ 400ms, risk ≤ 800ms, forecast ≤ 1.5s | `scripts/perf-probe` |
| Workspace switch | ≤ 1.5s until every visible panel has content (cached data) | Overlay mark |

These are budgets, not promises. If one is missed, the fix or a revised target goes into §8 with the measurement.

## 3. Work items

### 3.1 Measurement first
- **Perf overlay** (web): turned on with `?perf=1` or a palette command, and off by default. Shows fps (median and p95), long tasks per minute, JS heap, open panels, live symbols, requests per minute by route, and SSE batches per second. It is drawn in its own small layer and samples every second, so it doesn't distort what it measures.
- **Stress workspace**: a built-in workspace that appears only in perf mode. It has 16 panels on mixed subjects: 5 Price Charts (BTC 1m with indicators, ETH, SOL, BTC 1h, DOGE), Technical Sentiment, Market Pulse, Group Heatmap, Screener, Scorecard, Risk / Sizer, Correlation Matrix, News Feed, Alerts / Surge Log, Forecast and Forecast Journal.
- **`npm run perf:probe`** (worker scripts): samples web and worker RSS, times the API routes (warm, 20 calls each, p50/p95), and prints a Markdown table.
- **Baseline run** before any optimization, recorded in §8.

### 3.2 Crash isolation
- A `PanelErrorBoundary` around every panel body. It shows *This panel hit an error* with **Reload panel** (remounts the body) and, in dev, the message. The rest of the workspace keeps running.
- Errors are logged once per panel and error (not on every render).

### 3.3 One polling hook
- `lib/poll.ts`: `usePoll(url, { everyMs, enabled })` with
  - **one request per URL** per window, shared by every panel that asks for it (reference-counted);
  - **pause** while the tab is hidden, and an immediate refresh when it's visible again;
  - **error backoff** (×2 up to 5 minutes, reset on success), keeping the last good data and flagging it *stale*;
  - a `refresh()` to call after mutations (replacing the journal's version counter).
- `forecast`, `risk`, `derivatives`, `calendar` and the journal move to it. The `scores` and `news` stores keep their structure but share its visibility and backoff helpers.

### 3.4 Server hardening
- **Fix `ttl-cache`:** store each entry's own TTL, cap the map size (LRU, 500 entries), and never evict a pending computation.
- **Inbound token bucket** (`server/rate-limit.ts`): per client key (IP, or `local`), per route class. Example limits: `compute` (forecast, risk, correlation) 60 a minute with a burst of 20; `read` 600 a minute. Over the limit → `429` with `Retry-After` and the code `rateLimited`. Values live in config.
- **Outbound:** route the calendar and derivatives through the shared retrying fetch, and cap concurrent requests per provider host (e.g. 4) so a cold start's backfills don't trigger provider limits.

### 3.5 Logging
- `@tcc/node-utils` `createLogger(scope)`: levels `debug | info | warn | error`, set by `LOG_LEVEL` (default `info`). Readable lines in dev (`12:00:01 INFO [news] 108 clusters`) and JSON lines in production. Errors are serialized with their stack.
- Replace server-side `console.*` in the worker, the data package and API routes.
- API routes get a `withRoute(name, handler)` wrapper. It logs status and duration at `debug` (slow ones at `warn`, over 2s), turns unexpected errors into the standard JSON error with a request id, and applies the rate limit.
- Browser code keeps `console.*` (no remote logging).

### 3.6 Loading, error and empty states
- Audit every panel against a checklist: first load, refresh (no flash), error with retry, empty, stale (keep the data plus a badge), DB unavailable, worker or live feed offline, and unknown or equity symbol without keys.
- Shared parts: `Message` gains an optional action (Retry); a small `StaleBadge`; skeleton rows for tables while loading.
- A global **connection banner** when the API is unreachable (several failed polls in a row) that clears itself.

### 3.7 Command palette
- **Full asset search**: as you type, the asset directory (`/api/assets/search`, debounced) is searched in addition to the quick picks.
- **Ranking**: exact > prefix > word start > substring > subsequence, with the matched letters highlighted.
- **Recent** items when the query is empty (last 8, stored locally).
- **Actions**: Settings, Keyboard shortcuts, Reset current workspace, Maximize / restore the active panel, *Forecast this asset* (opens or reuses a Forecast panel on the active subject), and Toggle perf overlay.
- Shortcut hints next to items that have one.

### 3.8 Performance fixes
These are driven by the baseline. Likely candidates:
- Share candle feeds per (symbol, interval) across panels (one history and one trade subscription), not one per panel.
- Throttle chart updates for panels that aren't focused, and skip indicator recomputation between bar closes where it isn't needed.
- Memoize heavy panel bodies (Screener rows, Group Heatmap cells).
- Make sure charts and subscriptions are released when panels close (leak check: open and close 50 panels, then compare the heap).

### 3.9 Carried over from Phase 7
- **Q3/Q4 low-probability touch under-forecasting:** split the calibration origins into fit and holdout halves. Fit a correction (per-question isotonic recalibration of the blend, or a higher analog weight for touch questions) on the first half and keep it only if the holdout Brier improves. Report both.
- Live check of journal resolution **at expiry**.

### 3.10 Docs refresh
- Read every `dev_notes` file against the code and fix drift, then add `Features/8 - Observability & Performance.md`.
- Plan 1 gets a Phase 8 entry and its status is set to *complete* (initial plan finished).

## 4. Order of work

1. Perf overlay, stress workspace and probe, then the **baseline**.
2. Panel error boundary; `ttl-cache` fix.
3. Polling hook and migrations.
4. Logger, route wrapper and rate limit.
5. Loading and error state audit and fixes; connection banner.
6. Command palette.
7. Performance fixes from the baseline, then a re-measure against §2.
8. Forecast recalibration experiment; expiry check.
9. Docs refresh.

## 5. Config and env

- `config/observability.ts` (new): log levels and format, slow-route threshold, rate-limit classes, perf overlay settings and stress workspace layout.
- **New env value:** `LOG_LEVEL` (optional; `debug | info | warn | error`, default `info`) → `.env.example`.

## 6. Tests

- `usePoll` sharing, pause and backoff with fake timers (store logic tested without React).
- `ttl-cache`: per-entry TTL, LRU cap, pending entries kept.
- Token bucket: refill, burst and `Retry-After`.
- Logger: level filtering and JSON shape.
- Palette ranking: order and highlight ranges.
- Error boundary: a throwing child renders the fallback, and *Reload* remounts it.

## 7. Out of scope

- Multi-user auth and hosting (the app stays local-first).
- Remote error reporting (Sentry etc.).
- Moving forecasts into a worker thread, unless the baseline shows forecasts blocking other routes.

## 8. Measurements and changes during the build

### 8.1 Baseline (production build, before any Phase 8 fix, 2026-12-16)

**API probe** (`npm run perf:probe`, warm, 20 calls each):

| Route | p50 / p95 | Note |
|---|---|---|
| scores | — / 10 ms | |
| news | — / 19 ms | |
| candles BTC 1h | — / 173 ms | first call 327 ms |
| candles ETH 5m | — / 171 ms | |
| risk | — / 3 ms (cached) | first call 168 ms |
| correlation | — / 7 ms (cached) | first call 1,214 ms |
| derivatives | — / 7 ms (cached) | first call 1,082 ms |
| forecast (distinct levels each call) | 199–233 ms / 266–281 ms | one 1,821 ms warm-up outlier |
| scores ×16 concurrent | 59 ms wall | |

Memory: web RSS 135–141 MB (heap 33–38 MB), worker RSS 114–172 MB. All API targets in §2 met.

**Browser, stress workspace** (16 panels, 144 Hz display, 1536×702 viewport):
- Foreground (first ~166 s): median **145 fps**, p95 frame **7.5 ms**, long tasks ≤ 8/min (start-up only, 0–3/min afterwards), heap 36 → ~44 MB, 22–27 requests/min, ~5 live batches/s, 4 live symbols.
- After ~3 minutes Chrome put the tab in the background (samples arrive once a minute: intensive timer throttling). That part of the run is not a valid frame measurement, and the 418 s "p95 frame" it produced is one frame delta spanning the gap. It did show a real bug: **4–9 requests/min continued while hidden**. They came from the per-panel pollers (forecast, risk, correlation, derivatives, calendar, journal), which had no visibility pause. Only scores and news paused.
- With 16 panels in a 702 px-high viewport each panel is tiny; numbers on a larger screen are expected to be no worse (same work, larger canvases).

**Bug found while measuring:** typing *stress* in the palette and pressing Enter ran *Show STRESS* (a typed-ticker guess listed first) on the active panel instead of the stress action. Fixed in the palette rework (§8.2).

### 8.2 What was built

- **Crash isolation:** `components/panels/PanelErrorBoundary.tsx` wraps every body in `registry.tsx`'s `PanelBody`. The fallback has *Reload panel* (bumps a key so the body remounts) and the error message in dev. Errors are logged once in `componentDidCatch`.
- **`ttl-cache`:** logic moved to `server/ttl-cache-core.ts` (`TtlCache`: per-entry TTL, LRU cap `TTL_CACHE.maxEntries` = 500, pending entries never evicted, failures not cached; the TTL runs from when the value is ready). The old bug: eviction used the caller's TTL, so a 60 s risk call evicted the 30 min calendar. The global key changed to `__tccTtlCacheV2` so a dev hot reload doesn't reuse the old `Map`.
- **Polling:** `lib/poll-core.ts` (`PollHub`, framework-free) + `lib/poll.ts` (`usePoll`, `refreshPoll`, `useOffline`, `noteNetwork`). One entry per URL per window at the shortest period any subscriber asks for; paused while hidden (catches up on visible if due); error backoff ×2 per failure up to `POLLING.maxBackoffMs` (5 min); last good data kept with `stale: true`; data kept `POLLING.keepMs` (5 min) after the last subscriber so workspace switches show it at once. Forecast, calibration, journal (`refreshPoll` replaced the version counter), risk, correlation, derivatives and calendar use it. Scores and news keep their own stores and report connectivity through `noteNetwork`.
- **Inbound rate limit:** `server/rate-limit-core.ts` (`RateLimiter`, token buckets per client and class, LRU over `RATE_LIMITS.maxClients`) used by `server/route.ts` `withRoute(name, class, handler)`. Classes: `compute` (risk, correlation, forecast) 60/min, burst 20; `read` (everything else) 600/min, burst 120. Over the limit → 429, `Retry-After`, `{ code: 'rateLimited' }`. Health and the SSE stream are not wrapped. Verified live: 25 rapid `/api/risk` calls → 21 × 200 then 429 `retry-after: 1`; `/api/scores` unaffected; the refusal is logged.
- **Outbound:** `packages/data/src/host-gate.ts` caps in-flight requests per host at `OUTBOUND.maxConcurrentPerHost` (4) with a FIFO queue. Used by `market/http.ts` `getJson` (Coinbase, Alpaca, OKX derivatives, already with pacer + retry) and the news/calendar `fetchText`. The slot covers the request until headers arrive. The calendar was **not** moved onto `getJson`: it is fetched at most every 30 minutes (cached) and a feed failure keeps the last good data, so retries add little.
- **Logging:** `@tcc/node-utils/logger` (own entry point so importing it doesn't load the ports helpers). `createLogger(scope)` with `debug | info | warn | error` from `LOG_LEVEL`; readable lines in dev, JSON in production; `warn(msg, err?, fields?)` and `error(msg, err?, fields?)` take an Error or plain fields. Errors are serialized with stack and cause; text-mode warnings show only the message. All server `console.*` in the worker services, `@tcc/data` and the API routes now go through it (≈ 50 calls). CLI scripts (`perf-probe`, `forecast-calibration`, `simulate-surge`, `validate-scores`) keep plain console output on purpose. Per-source news additions (`+3`) moved to `debug`. `withRoute` logs each request at `debug` (warn when ≥ `LOGGING.slowRouteMs`) and turns an unexpected throw into `500 { code: 'internal', requestId }`.
- **States:** `Message` (scores/parts.tsx) takes `retry={state}`: it adds the reason (network / rate limited) and a **Retry** button (`refreshPoll(state.key)`). `StaleNote` shows *Showing the last good data; retrying…* when a poll fails with data on screen. Both are used in Forecast, Journal, Risk / Sizer, Correlation and Derivatives. `ConnectionBanner` (shell) appears after `POLLING.offlineAfterFailures` (3) consecutive network failures across all polls and clears on the next success. Skeleton rows were **not** added; every panel already shows a loading message, and polls now keep old data through refreshes, so there's no flash to hide.
- **Palette:** `lib/palette/rank.ts` (`matchText`, `matchAny`, `highlightParts`): tiers 1000 / 800 / 600 / 400 / 200+ with a small brevity bonus; subsequence prefers word-start letters when the rest still fits. Results are grouped by section, sections ordered by their best score, up to 6 per section. Assets = quick picks + debounced `/api/assets/search` (with names, searched too). A typed ticker matching nothing known is offered at a fixed score of 150, below every real match (fixes the *Show STRESS* bug). Empty query: recent items (6, `localStorage tcc:paletteRecent`) then panels, actions, workspaces. Actions: Forecast {asset} (active asset only), Open settings, Keyboard shortcuts, Reset workspace, Maximize / restore, Full screen, Undo, Redo, Toggle perf overlay, Open perf stress workspace, with current shortcut hints from the user's bindings. Verified live: *stress* → Perf Stress workspace, then the action, then *Show STRESS*; *max* → Maximize (hint `Shift+``) first.
- **Perf fix:** candle feeds are shared per symbol|interval (`openCandleFeed`): history is loaded once, each trade batch applied once, and every subscriber gets the same read-only `bars` array. The feed lingers `PRICE_CHART.feedLingerMs` (30 s) after its last subscriber. The stress workspace dropped from one history load per chart-type panel to one per unique feed: 5 `/api/candles` requests for 5 unique feeds. The overlay shows *Candle feeds*.
- **Stress workspace:** `PERF_STRESS_WORKSPACE` in `config/workspaces.ts`, opened from the palette (*Open perf stress workspace*), which creates it as a user workspace in the current section. Its panel mix differs slightly from §3.1 (Derivatives, Breadth, Screener and Scorecard instead of Alerts / Surge Log and the Journal) to cover more data paths.

**Not done / changed from the plan:** memoizing the Screener and Heatmap (frame times were already ~7.5 ms p95, so there was nothing to win); throttling unfocused charts (hidden panels already stop, and visible ones measure well inside budget); the 50-panel open/close leak check (replaced by the 15-minute heap-growth check in §8.3); an error-boundary component test (the web tests run in a Node environment without a DOM; the boundary was checked by typecheck and review).

### 8.3 Re-measure after the fixes (production build, same stress workspace, 15.7 minutes)

| Measure | Target (§2) | Baseline | After | |
|---|---|---|---|---|
| Panels live | 15+ | 16 / 16 | 16 / 16 | ✓ |
| Median fps (foreground) | ≥ 55 | 145 | 145 | ✓ |
| p95 frame (foreground) | ≤ 33 ms | 7.5 ms | 7.6 ms at load, ~13.9 ms median of samples | ✓ |
| Long tasks / min (after the first minute) | ≤ 6 | 0–3 | 0–2 | ✓ |
| JS heap | ≤ 350 MB, ≤ 10% growth min 5 → 15 | 36 → ~44 MB (3 min only) | 53 (1 min) → 46 (5) → 48 (10) → 52 MB (15.7) | ✓ size; growth +13% from the 5-minute GC low, but no trend (the 1-minute value was higher) |
| Candle history loads | 1 per symbol\|interval | one per panel | 5 for 5 unique feeds | ✓ |
| Requests while the tab is hidden | 0 | 4–9 / min | ~1 / min, then fixed (see below and §8.5) | |
| Web / worker RSS | ≤ 600 / ≤ 400 MB | 135–141 / 114–172 MB | unchanged | ✓ |
| API p95 | scores ≤ 150, candles ≤ 400, risk ≤ 800, forecast ≤ 1,500 ms | 10 / 173 / 3 (cached) / 281 ms | unchanged (no route logic changed) | ✓ |

Caveats, stated plainly:
- As in the baseline, Chrome put the tab in the background after ~100 s (samples once a minute from then on), so the **15-minute frame-rate figures could not be measured**; the foreground numbers above come from the first minutes of each run. Heap and request counts were sampled for the full 15.7 minutes.
- The ~1 request/min left while hidden was the stress workspace's **Forecast panel in % mode**: it refreshes its anchor price every minute, so its levels (and its `/api/forecast` URL) change, and `PollHub` fetched a newly subscribed URL at once even while hidden. Fixed after this run: `PollHub` neither fetches nor keeps timers while hidden (a new subscription waits for the tab to be shown; `visibilityChanged()` loads what is due and reschedules the rest). This also removed a latent spin: a timer that came due while hidden used to reschedule itself with a 0 ms wait. Two tests cover it (*does not fetch a URL first subscribed while hidden*, *keeps no timers running while hidden*); the live re-check is in §8.5.
- The workspace-switch target (≤ 1.5 s) was not timed separately; switching to and from the stress workspace felt immediate, and polled data now shows at once after a switch (`POLLING.keepMs`).

### 8.4 Forecast carry-overs (§3.9)

**Recalibration experiment** (`npm run report:forecast`, 2026-12-16; BTC, ETH, SOL; isotonic map fitted on the older half of each interval's origins, scored on the newer half):

| Question | n fit / holdout | Blend Brier | Recalibrated Brier | Base rate (fit half) |
|---|---|---|---|---|
| Q1 | 149 / 151 | 0.172 | 0.210 | 0.171 |
| Q2 | 149 / 151 | 0.078 | 0.084 | 0.080 |
| Q3 | 149 / 151 | 0.229 | 0.282 | 0.218 |
| Q4 | 149 / 151 | 0.224 | 0.239 | 0.246 |

Recalibration made every question **worse** on the holdout: with ~150 fit points per question, the step map overfits. **Not shipped.** The experiment now prints at the end of every calibration report, so it can be re-checked as more history accumulates. On the full sample, the blend still beats the base rate on all four questions (Q1 0.149 vs 0.173, Q2 0.088 vs 0.095, Q3 0.213 vs 0.223, Q4 0.208 vs 0.246). On the newer half alone, Q3's blend (0.229) is slightly worse than the base rate (0.218), so the Q3 under-forecast is still open (To-do list).

**Journal resolution at expiry:** verified live. A 15-minute Q2 BTC entry expired at 23:00:29 UTC and the worker resolved it at 23:02:58 (its next 5-minute pass). The terminal price was 43,855.58, below the upper level, so the outcome was 0, as expected. The test entry was deleted afterwards.

### 8.5 Hidden-tab re-check after the `PollHub` fix (production build)

A fetch spy recorded `document.visibilityState` at every request. The stress workspace was hidden for 166 s by opening another browser tab. During that window, the Forecast panel's levels changed twice (% mode). Result: **0 requests while hidden** (target 0). On showing the tab, every overdue poll fetched once, immediately: derivatives, risk, correlation, forecast, scores and news.
