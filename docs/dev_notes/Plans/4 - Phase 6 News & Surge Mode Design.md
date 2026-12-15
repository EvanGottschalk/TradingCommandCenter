# 4 - Phase 6: News & Surge Mode Design

Status: **implemented** (2026-12-14). This doc turns Plan 1 §4.2, §5.4, §5.5 and §8 into the design that was built.

## 1. Goals (Plan 1, Phase 6)

- News ingestion, de-duplication and clustering.
- Impact scoring: −100…+100, with confidence, affected assets, scope (asset / sector / market) and half-life. Rules come first; an optional LLM pass refines them, with a daily cost cap.
- A **news component** in the scores (the FA score), which flows into the composite, groups and market.
- **Surge Mode:** bellwether move detection → faster news polling plus a targeted search → attribution → an **Event Card**; then cool-down.
- Panels: **News Feed**, **Fundamental Sentiment**, **Economic Calendar** and **Alerts / Surge Log**. The News Desk workspace is live.
- Done when: a simulated sharp BTC move triggers Surge Mode and produces an attributed Event Card.

## 2. Key decision: keyless sources by default

The `.env` has no news keys (Finnhub, CryptoPanic, X, Reddit and Anthropic are all empty). The whole pipeline therefore works with **no keys at all**:

| Source | Kind | Credibility | Notes |
|---|---|---|---|
| Cointelegraph, Decrypt, The Block, Bitcoin Magazine | crypto RSS | 0.6–0.75 | All return 200 with a generic User-Agent |
| CNBC (top news, markets), MarketWatch | markets RSS | 0.75–0.8 | |
| Federal Reserve press, SEC press, Treasury OFAC | official RSS | 0.95–1.0 | Market-scope by default |
| Google News search RSS | targeted search | 0.55 | Used only in Surge Mode (per-symbol query); backoff on 429 |
| Forex Factory weekly JSON | economic calendar | – | Read by the web route; 30 min cache |

Probed and dropped: CoinDesk (429), Yahoo RSS (404), BLS (403) and Reddit JSON (403).

The optional keyed sources from Plan 1 (Finnhub, CryptoPanic, X) are left as to-dos. With `ANTHROPIC_API_KEY` set, the LLM scorer and LLM attribution switch on by themselves. Without it, rule-based scoring and attribution are used, which is what Plan 1 calls for when the cost cap is reached.

## 3. Pipeline

```
RSS sources ──poll (per-source interval)──► parse (core/news/rss) ──► NewsItem (id = hash(url))
     │                                                            │
     │      Surge Mode: interval × surgeFactor + Google News query │
     ▼                                                            ▼
 tag entities (registry symbols + aliases) ─► rule impact ─► cluster (Jaccard + entity overlap, window)
                                                              │
                         optional LLM pass (Haiku → Sonnet on high/ambiguous), $/day cap
                                                              │
                     NewsStore (memory, 72h) ⇄ Postgres news_items  ──► Redis tcc:news:feed (web)
                                                              │
                     ScoreEngine.newsFor(symbol) ─► news component series (causal, decayed)
```

### 3.1 Items and clustering (`packages/core/src/news`)

- `NewsItem`: id (FNV-1a hash of the normalized URL), source, title, url, publishedAt, fetchedAt, tags (symbols), scope, ruleImpact, and an optional llm result.
- Tokens: lowercase words, stop-words removed, trailing plural stripped.
- An item joins the best cluster seen within `CLUSTER.windowMs` when the Jaccard similarity of titles is ≥ `CLUSTER.jaccard`, or when it is ≥ `CLUSTER.jaccardWithEntity` and they share a tagged symbol. Otherwise it starts a new cluster.
- A cluster's impact is the impact of its most credible item, multiplied by a confirmation boost of `1 + boost × (distinct sources − 1)` (capped). Its confidence uses the item's confidence, raised in the same way.

### 3.2 Rule impact

`config/news.ts → IMPACT_RULES` is a lexicon of regexes with signed points, an optional category and an optional half-life.

- Impact = the strongest match + `secondaryShare` × the sum of the others, clipped to ±100.
- Confidence = source credibility × (matched ? `matchedConfidence` : `unmatchedConfidence`).
- Scope: official sources and macro terms (Fed, CPI, tariffs…) give market scope; a tagged symbol gives asset scope; crypto-wide terms give sector scope.
- Half-life: from the matched rule, else from the scope's default.

### 3.3 LLM scorer (optional)

- Uses `@anthropic-ai/sdk` `messages.parse` with a zod structured output.
- New clusters are scored in batches of up to `LLM.batchSize` with **`claude-haiku-5-5`** at low effort. A story whose |impact| ≥ `LLM.escalateImpact` or whose confidence is < `LLM.escalateBelowConfidence` is re-scored with **`claude-sonnet-5-5`**.
- Cost = usage × the per-model prices in `config/news.ts`. Spend is added to the Redis key `tcc:news:llm:<UTC date>`. Before each call the scorer checks the spend so far plus an estimate against `LLM.dailyCapUsd` ($5). At the cap, rules alone are used until the next UTC day.
- Headlines are untrusted data: the system prompt says so, and the output is schema-checked and clamped.

### 3.4 News component (score)

For asset *a* at bar close *t*:

```
raw(t) = Σ_clusters  impact/100 · confidence · w(scope, a) · 0.5^((t − publishedAt)/halfLife),  publishedAt ≤ t
w = 1 (asset tag match) · sectorWeight (sector story, same class) · marketWeight (market story)
news(t) = tanh(raw / NEWS_COMPONENT.saturation)       NaN for bars before the pipeline's coverage start
```

- Added as a feature (`news.stories`) on each asset. Groups and the market get it through the existing member-weighted aggregation.
- Removed from `PENDING_COMPONENTS`.
- The Screener's FA column and the Fundamental Sentiment score show `components.news`.

## 4. Surge Mode

- **Bellwethers** (`config/reactive.ts`): BTC and ETH (crypto, keyless). SPY and QQQ are listed too and are used when Alpaca keys exist.
- Every `SURGE.pollMs` (30 s; 10 s while a surge is active) the service loads 1m candles and computes:
  - `z = r15 / (σ1m · √15)`, where r15 is the log return of the last 15 minutes and σ1m is the stdev of the 1m log returns in the lookback window before it.
  - `volumeRatio` = volume over the last 15 minutes ÷ the median 15-minute volume in the lookback window.
- **Trigger:** |z| ≥ `zTrigger` (3), or (`volumeRatio` ≥ `volumeTrigger` and |z| ≥ `volumeMinZ`). A symbol in cool-down can't trigger.
- **On trigger:**
  - A `SurgeEvent` is created (active).
  - News enters Surge Mode for `surgeWindowMs`: source intervals × `surgeIntervalFactor`, plus a Google News search for the symbol's name.
  - After `attributionDelayMs`, the event is attributed, and attributed again at each re-attribution step.
- **Ends** when |z| < `endZ` for `endPolls` polls in a row, or after `maxDurationMs`. Then cool-down (`cooldownMs`) starts.
- **Rule attribution:** each cluster in [start − lookback, now] gets `|impact|/100 · confidence · tagMatch · recency · directionAgreement`.
  - tagMatch: 1 for the symbol, `sectorMatch` for a sector story, `marketMatch` for a market story.
  - directionAgreement: 1 if the sign matches the move, `oppositeSign` if not, `neutralSign` if impact is 0.
  - The top three become the card's candidates. The card is "attributed" when the best score ≥ `minScore`, otherwise "unexplained".
- **LLM attribution** (key set and under the cap): `claude-sonnet-5-5` picks a candidate (or none) and writes a one-line explanation and a confidence.
- **Simulation:** `POST /dev/surge?symbol=BTC&move=-0.03` on the worker (only when `SURGE.devEndpoint` is on and `NODE_ENV` ≠ production). It appends a synthetic 15-minute move with a volume spike to the real recent candles and runs the same detector and flow; the event is flagged `simulated`. The script is `npm run surge:simulate -w @tcc/worker -- BTC -0.03`.

## 5. Storage

- Migration `0009`:
  - `news_items` (id text PK, source, title, url, published_at, fetched_at, cluster_id, tags text[], scope, impact real, confidence real, half_life_ms, llm jsonb). Index on published_at.
  - `surge_events` (id text PK, symbol, started_at, ended_at, direction, z, return_pct, volume_ratio, simulated, status, card jsonb).
- On startup the worker loads the last `NEWS.retentionMs` of items and the last surges. Saving is best effort; without a database, memory only.
- Redis:
  - `tcc:news:feed` (JSON: clusters, surges, status) plus a publish on `tcc:news:updated`.
  - `tcc:news:llm:<date>` (spend).

## 6. Web

- `/api/news`: the feed from Redis (clusters, surges, source status, LLM status, surge mode). The panels poll every `NEWS_UI.pollMs`.
- `/api/calendar`: Forex Factory this-week JSON, normalized, memoized for `CALENDAR.cacheMs`.
- Panels:
  - **News Feed:** pinned Event Cards; story rows with a signed impact chip, source and confirmations, age, and asset chips that send the asset to the panel's link color; filter by subject.
  - **Fundamental Sentiment:** the FA score (from scores) for the subject, with confidence, and its top stories by decayed weight.
  - **Economic Calendar:** this week by day, with impact dots, countdown, forecast and previous; filters for impact and currency.
  - **Alerts / Surge Log:** surge history with z, move, volume, status and the attributed cause; clicking a row sends the symbol to the link color. User-defined alerts stay a to-do.

## 7. Deferred (to-do list)

Finnhub, CryptoPanic and X adapters; Reddit; observed-reaction calibration of impact; user alerts; embedding-based clustering; equity bellwethers without Alpaca.

## 8. Changes after the live run (2026-12-14)

- **Planted cause in simulations.** `surge:simulate` plants a labelled story from the *Simulation* source (2 minutes before the move, example.com link) unless `--no-cause` is passed, so attribution is tested against a known answer. Planted stories show in the feed but are never saved and never count in scores (`SURGE.simulatedSource`, `simulatedHeadlines`, `simulatedCauseLeadMs`).
- **Kind weights in the news component.** Search-only stories count ×0.35 (`NEWS_COMPONENT.searchOnlyWeight`) and price-action recaps ×0.3 (`categoryWeights.price`). The Surge Mode search had added ~100 paraphrased bearish stories, pulling the market FA to 28. With kind weights it settled near 46. `FeedCluster.scoreWeight` carries the factor, so Fundamental Sentiment ranks stories the same way the score weighs them.
