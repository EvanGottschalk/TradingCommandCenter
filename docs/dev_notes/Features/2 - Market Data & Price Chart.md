# 2 - Market Data & Price Chart

**Status:** Built (Phase 2, 2026-12-14). Crypto is fully live; US equities are implemented but untested until Alpaca keys are added (see §5).

---

## 1. What it is

Real prices in TCC. Any asset panel can resolve a symbol (BTC, DOGE, AAPL…) to a data provider, load its candle history, and receive live trades. The **Price Chart** panel is the first panel built on it: candlesticks + volume, an interval switcher, an OHLC legend, and a live-status badge.

## 2. How it works for the user

- **Pick a symbol:** the subject chip's search box queries every configured provider (e.g. typing "doge" shows *DOGE · Dogecoin*). Quick picks still appear first. A symbol that isn't listed can still be typed and used.
- **Interval switcher:** 1m · 5m · 15m · 1H · 4H · 1D. Each timeframe has a default (Scalp → 5m, Intraday → 1H, Swing → 4H). A chosen interval is remembered per panel **for the timeframe it was chosen on**, so switching the timeframe chip returns to that timeframe's default.
- **Legend:** symbol · name, O/H/L/C, % change of the bar, volume. It follows the crosshair while hovering, otherwise shows the live bar.
- **Live badge:** *Live* (green) when the worker's feed for that venue is connected; *Connecting…*; *Live feed offline* (history only; tooltip explains how to start the worker).
- **Zoom keys:** `=` / `-` / `\` zoom in / out / fit (Premiere Timeline zoom), on the active Price Chart.
- **Times** are shown in the browser's local time zone.
- **Link colors:** changing a linked chart's symbol moves every panel on that color (Phase 1 link bus).
- **Errors:** unknown symbol → "No market data for X" (+ the Alpaca-key hint for stocks when no equity provider is configured); provider failure → "Could not load candles" + Retry; provider down but cache present → chart shows cached bars with a "Showing cached candles" note.
- Background tabs and panels behind a maximized panel stop streaming; they reload history when shown again.

## 3. Providers

| Asset class | Provider | Key needed | History | Live |
|---|---|---|---|---|
| Crypto | Coinbase Advanced Trade (public market data) — price of record | No | REST candles (350/request, paged; 4H built from 1H) | WebSocket `market_trades` + `heartbeats` |
| US equities/ETFs | Alpaca Market Data, IEX feed | `ALPACA_API_KEY` / `ALPACA_API_SECRET` | REST bars (all intervals native) | WebSocket `v2/iex` trades |

Symbol resolution order (`config/data_providers.ts → SYMBOL_RESOLUTION_ORDER`): crypto first, then equities. Provider symbol lists are cached for an hour.

## 4. Technical design

```
Browser (one EventSource per window, refcounted per symbol)
   │  GET /api/candles?symbol&interval     GET /api/stream?symbols=A,B (SSE)
   ▼
Next.js API ──► MarketDirectory (resolve/search) ──► provider REST
   │   │
   │   └─ candles hypertable (cache)            LiveHub (1 Redis subscriber per server)
   │                                               │ sets  tcc:md:want:<SYM>  (TTL 60s, refreshed)
   ▼                                               │ hears tcc:md:trades:<SYM>, tcc:md:status
Redis ◄──────────────────────── worker LiveMarketService
                                  ├─ reads want keys every 3s → (un)subscribes provider sockets
                                  ├─ batches trades per symbol every 250ms → PUBLISH
                                  └─ closed 1m bars → candles table (first partial minute skipped)
```

### 4.1 Storage: one `candles` hypertable
`(asset_id, venue, interval, ts)` primary key, TimescaleDB hypertable on `ts` (migrations `0003`–`0005`). It replaced the Phase 0 `candles_1m` table, which never held data.

**Change from the plan (§4.1):** the plan had higher intervals as continuous aggregates over 1m data. That needs deep 1m history (a year of daily bars = ~525k 1m rows per asset, ≈1,500 Coinbase requests to backfill), so instead each interval's history is fetched natively from the provider and **cached** in the table; the worker adds live 1m bars. Continuous aggregates can be revisited if a feature needs long 1m-derived history.

### 4.2 History (`packages/data/src/market/candle-store.ts`)
`loadHistory` reads stored bars, then fetches only what's missing from the provider — at least the last 2 bars, so the forming bar is current — upserts them, and merges. If the database is down it skips the cache for 30s (`cacheRetryAfterMs`) instead of waiting on each request; if the provider is down it returns stored bars marked `stale`.

### 4.3 Live path
- **Worker** (`apps/worker/src/market/`): `SocketFeed` base (reconnect with backoff 1s→30s, idle timeout 30s, resubscribe on reconnect), `CoinbaseFeed`, `AlpacaFeed`, `TradeBatcher`, `MinuteBarBuilder`, `LiveMarketService`. Worker `/health` now includes `feeds: { coinbase: true }`.
- **Web** (`apps/web/src/server/live-hub.ts`, `app/api/stream`): one Redis subscriber + command connection per server process, refcounted channel subscriptions and want keys. The stream sends `symbols`, `status` and `trades` events (`config/api_routes.ts → STREAM_EVENTS`) plus a heartbeat comment every 15s.
- **Browser** (`apps/web/src/lib/market/live.ts`): one EventSource per window; panels `subscribeTrades(symbol, fn)`; the symbol set change reopens the stream (debounced 300ms). `useLiveStatus(symbol)` drives the badge.
- **Bar update** (`packages/core/src/candles.ts → applyTradeBatch`): the same function updates the worker's 1m bars and the chart's bar at any interval; a new bucket opens at the previous close.

### 4.4 Chart (`apps/web/src/components/panels/bodies/PriceChartBody.tsx`)
TradingView **lightweight-charts 5** (Apache-2.0; its attribution logo is kept on, as the license asks). Colors come from `config/theme.ts`, sizes/zoom from `config/ui_config.ts → PRICE_CHART`, text from `config/ui_text.ts → PRICE_CHART_TEXT`. Price precision adapts to the price (2 decimals ≥ 1, ~4 significant digits below).

Since Phase 3 the chart gets its bars from `lib/market/candle-feed.ts` (`openCandleFeed`: history + live trades), shared with the Technical Sentiment panel, and has an *Indicators* menu (overlays + panes): see `Features/3 - Technical Analysis.md`.

### 4.5 API

| Route | Purpose |
|---|---|
| `GET /api/candles?symbol=&interval=&limit=` | `{ symbol, name, assetClass, venue, interval, candles, stale }`; errors carry `code` (`invalid` / `unknown` / `provider`) and `equitiesUnavailable` |
| `GET /api/assets/search?q=` | `{ results: [{ symbol, name, assetClass, venue }], equitiesUnavailable }` |
| `GET /api/stream?symbols=A,B` | SSE (see 4.3) |

### 4.6 Config
`config/data_providers.ts` (`COINBASE`, `ALPACA`, `MARKET_DATA`, `SYMBOL_RESOLUTION_ORDER`), `config/timeframes.ts` (`INTERVAL_SECONDS`, `INTERVAL_LABELS`), `config/ui_config.ts` (`PRICE_CHART`), `config/ui_text.ts` (`PRICE_CHART_TEXT`), `config/api_routes.ts` (routes, `API_ERROR_CODES`, `STREAM_EVENTS`).

## 5. Open items
- **Alpaca (equities) is untested against the live service** — no keys configured yet. Parsing is unit-tested. Add keys to `.env` and verify history, search and the live feed.
- Alpaca lists ETFs as `us_equity`, so SPY etc. are classed `equity`, not `etf`.
- Trades that arrive between a chart's history fetch and its live subscription can be missed (the next trade corrects close/volume, not a missed high/low). Minor; revisit if it shows.
- Crypto derivatives data (funding, OI — Binance perps per decision 6) is not in Phase 2; it comes with the Derivatives panel (Phase 4).
- TanStack Query (plan §2) isn't used yet; history fetches are de-duplicated by `lib/market/history.ts`. Adopt it when more panels share server data (Phase 4).
