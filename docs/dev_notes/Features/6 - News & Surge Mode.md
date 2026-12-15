# 6 - News & Surge Mode (news feed, FA score, bellwether surges, Event Cards, economic calendar)

**Status:** Built in Phase 6 (2026-12-14). Design: `Plans/4 - Phase 6 News & Surge Mode Design.md`.

---

## 1. What it is

The app reads the news, scores how much each story should move prices, and folds that into the scores as the **news (FA) component**. It also watches a few bellwether assets for sharp moves. When one jumps or drops, it enters **Surge Mode**: news polling speeds up, a targeted search runs, and an **Event Card** says which story most likely caused the move.

Four panels, all in the **News Desk** workspace:

- **News Feed**: clustered stories with impact, sources and tags; active Event Cards pinned on top.
- **Fundamental Sentiment**: the FA score of an asset, group or the market, and the stories behind it.
- **Economic Calendar**: upcoming macro releases (Forex Factory) with forecast and previous values.
- **Alerts / Surge Log**: every surge (real and simulated), with its move, z and cause.

## 2. How it works for the user

### News Feed
- Search box, a minimum-impact filter (All / ±10 / ±25 / ±50), and **subject vs all** (subject = stories that concern the panel's asset, group or market).
- Each row: impact chip (red bearish, green bullish), title (opens the article), source and the number of confirming sources, category, scope and asset tags, age.
- Status line: Surge Mode badge, healthy feeds (e.g. 9/10), and the scoring mode (*Rule-based* or *LLM*).
- Active Event Cards sit on top: the move (%, 15m, z, volume ×), the *likely cause* with its confidence and method, other candidates, and a *Simulated* tag for drills.

### Fundamental Sentiment
- FA score (0–100, from `components.news` of the score snapshot) with its band, plus bullish and bearish story counts.
- Stories ranked by their current contribution: impact × confidence × relevance weight × kind weight × time decay. Each shows its weight, source credibility and half-life.
- The Screener's **FA** column shows and sorts by the same value.

### Economic Calendar
- Filters: impact (High / Med+ / All) and currencies (Majors / All). Grouped by day; *in 4h 10m* countdowns; events within 60 minutes are highlighted.

### Alerts / Surge Log
- All / Active, *Hide simulated*. Click a row to expand its Event Card.

## 3. How it is computed

### Ingestion (`apps/worker/src/news/service.ts`)
- Keyless RSS/Atom feeds (`NEWS_SOURCES` in `config/news.ts`): Cointelegraph, Decrypt, The Block, Bitcoin Magazine, CNBC (top and markets), MarketWatch, the Fed, the SEC and Treasury OFAC. Each has a credibility, a poll interval and sectors. A source that fails backs off.
- Each story is tagged with assets (`ENTITY_ALIASES` plus tickers in the text), given a scope (asset / sector / market), and rule-scored by a regex lexicon (`IMPACT_RULES`): impact −100…+100, confidence, half-life, category.
- **Clustering** (`packages/core/src/news/cluster.ts`): within 18h, a story joins a cluster when its title-token Jaccard is ≥ 0.5 (≥ 0.3 if the two share an entity). Each confirming source raises the impact by 12%, capped at ×1.5.
- Items are stored in `news_items` (72h retention) and restored on restart. The feed is published to Redis `tcc:news:feed` every 30s; `/api/news` serves it.

### LLM scoring (opt-in: `ANTHROPIC_API_KEY`)
- `apps/worker/src/news/llm.ts`: batches of 10 clusters go to `claude-haiku-5-5` (structured output, effort low). A strong story (|impact| ≥ 50) or one scored below 0.4 confidence is escalated to `claude-sonnet-5-5` (effort medium, server-side refusal fallback).
- The LLM view is blended with the rule score at weight 0.75.
- **Cost cap:** each call's cost (usage × `LLM.pricing`) is added to Redis `tcc:news:llm:<UTC date>`. Calls stop at **$5/day** (`LLM.dailyCapUsd`).
- Prompts (`config/llm_prompts.ts`) treat headlines as untrusted data.
- Without the key the app runs rule-only, and the feed says *Rule-based scoring*.

### News component (`packages/core/src/news/component.ts`)
- A story counts for an asset at weight 1 if it names it, 0.4 if it's sector-wide in the asset's sector, and 0.3 if it's market-wide.
- **Kind weights:** stories found only by the Surge Mode search count ×0.35, because a targeted search returns a burst of paraphrases. Price-action recaps count ×0.3: they describe moves rather than cause them. Planted (simulated) stories count 0.
- Each event decays with its half-life. The causal sum is squashed by tanh(·/0.5) into the `news.stories` feature, which `combine()` maps to the 0–100 component. Before the news history begins (`since`), the series is NaN, so backtests don't see a fake neutral.
- The score engine gets this input via `NewsProvider.inputFor(symbol, assetClass)` (`packages/data/src/scoring-engine.ts`). News is no longer a pending component.

### Surge detection (`apps/worker/src/news/surge-service.ts`, `packages/core/src/news/surge.ts`)
- Every 30s (10s in Surge Mode) the worker reads 1m candles of the bellwethers (`BELLWETHERS` in `config/reactive.ts`): BTC, ETH, SPY, QQQ. Equities are skipped without Alpaca keys.
- z = 15-minute return ÷ (σ of 1m returns over the last 4h × √15). Volume ratio = the last 15 minutes vs the median 15-minute block.
- **Trigger:** |z| ≥ 3, or volume ×5 with |z| ≥ 1.5. **End:** |z| < 1 for 6 polls, or 2h. Then a 30m cooldown.
- A surge turns on **Surge Mode** for 30 minutes: source polling ×0.25 (min 15s) and Google News search RSS for the asset's name (45s).
- Surges are stored in `surge_events`.

### Attribution (`packages/core/src/news/attribution.ts`)
- Candidates are stories from 3h before the start to 30m after it.
- Score = |impact| × confidence × relevance (1 if tagged, 0.5 if sector, 0.6 if market) × recency (half-life 45m) × sign agreement (opposite sign ×0.25, neutral ×0.5) × a price-action discount (×0.4, since such recaps describe the move itself).
- The best candidate at or above 0.08 is the cause; its confidence is its share of the top candidates.
- The LLM (when on) re-ranks the top 12 and writes a one-line explanation.
- Attribution runs at the start, after 45s (search results in), and at 3m and 10m.

### Simulation (dev only)
```
npm run surge:simulate -w @tcc/worker -- BTC -0.03              # with a planted, labelled cause
npm run surge:simulate -w @tcc/worker -- BTC -0.03 --no-cause   # the move alone
npm run surge:simulate -w @tcc/worker -- ETH 0.04 "Your own headline"
```
- The script POSTs to the worker's `/dev/surge`, which is disabled when `NODE_ENV=production` or `SURGE.devEndpoint` is false.
- The move is added to the last 15 one-minute candles with ×8 volume, then runs through the real detection, Surge Mode and attribution.
- The planted cause is a story from the source *Simulation*, dated 2 minutes before the move, linking to example.com. It shows in the feed but is never saved or scored, so attribution is tested against a known answer.
- Simulated surges are tagged, ignore real candles, and end after 10 minutes.

### Economic calendar
- `/api/calendar` fetches the Forex Factory weekly JSON, normalizes times and impact, and caches it for 30 minutes (`CALENDAR` in `config/news.ts`).

## 4. Tests (`packages/core/src/news/news.test.ts`, 22 tests)
- RSS and Atom parsing, entity decoding, URL normalization and stable ids.
- Tagging (aliases, tickers, stoplist), scope classification, and the rule lexicon (sign, confidence, half-life).
- Clustering: merge, threshold, the confirmation boost and pruning.
- Component: weights, kind weights, causality, decay and NaN before coverage.
- Surge z and volume, the trigger, and the simulated move.
- Attribution: ranking, sign agreement, recency and the minimum score.

## 5. Live check (2026-12-14)
- Of the 10 feeds, 9 were up on the first poll (OFAC recovered on retry): 108 clusters, 4 with more than one source, 209 items restored after a worker restart. The calendar loaded the week.
- A simulated −3% BTC move with no cause opened a surge (z −7.3, volume ×5.6) and Surge Mode; the Google search added 97 stories. The card stayed *unexplained*: the best real candidate scored 0.04, below 0.08. That is the right result for a move with no news.
- With a planted cause, the card was *attributed* by rules at 82% confidence: the planted story scored 0.262, against 0.04 and 0.016 for the real candidates.
- In Chrome, all four News Desk panels were live; the pinned Event Card, the Surge Log and the FA score (market 46, BTC 51, SOL 36 after a Solana exploit story) showed correctly.
- Tuning after the live run:
  - Search-only stories and price recaps had pulled the market FA to 28 during a surge. Kind weights fixed this.
  - The calendar time column wrapped; it was widened.

## 6. Code map
| Path | Role |
|---|---|
| `config/news.ts`, `config/reactive.ts`, `config/llm_prompts.ts` | Sources, lexicon, clustering, component, LLM, calendar; bellwethers, surge, attribution; prompts |
| `packages/core/src/news/` | `rss`, `text`, `impact`, `cluster`, `component`, `surge`, `attribution`, `types` |
| `packages/data/src/news/` | `store` (news_items, surge_events), `feeds` (fetch, calendar) |
| `packages/data/drizzle/0009_news_tables.sql` | Migration |
| `apps/worker/src/news/` | `service` (NewsService), `surge-service`, `llm` |
| `apps/worker/src/scripts/simulate-surge.ts` | Simulation script |
| `apps/web/src/app/api/news`, `…/api/calendar` | API routes |
| `apps/web/src/lib/news/store.ts` | `useNewsFeed`, `useCalendar` |
| `apps/web/src/components/news/parts.tsx` | Chips, Event Card, story row |
| `apps/web/src/components/panels/bodies/` | `NewsFeedBody`, `FundamentalSentimentBody`, `EconomicCalendarBody`, `AlertsSurgeLogBody` |

## 7. Open items
- The LLM path is untested live (no key in this environment). The code follows the Anthropic SDK docs and is typechecked.
- Equity bellwethers (SPY, QQQ) are untested live (no Alpaca keys).
- More sources: Finnhub, CryptoPanic, X, Reddit.
- Calibrate impact against observed price reactions; embedding-based clustering; user-defined alerts and notifications.
