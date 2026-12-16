# App Full Description

**Last updated:** 2026-12-16 (end of Phase 8: the initial plan is complete; see "Status")

## What TradingCommandCenter is

TradingCommandCenter (TCC) is a command center for trading cryptocurrencies, stocks and other assets. It brings together three kinds of tools:

1. **Informational tools:** analysis, sentiment scores, news and predictions.
2. **Executive tools:** placing and managing real trades *(future)*.
3. **Automation tools:** running automated strategies *(future)*.

The first release focuses on **information**, built for **day trading**: positions opened and closed within 24 hours.

## Who it's for and why they'd use it

Active traders who want institutional-style analysis in one place. Instead of switching between a charting site, a news site, a sentiment dashboard and a spreadsheet, the trader arranges everything as panels in one workspace. The panels are linked, so selecting an asset in one updates the others.

## How it looks and feels

- A dark, sleek, "alien computer" look: near-black surfaces, thin glowing borders, luminous accents, monospace numbers.
- A thin **left rail** to choose an app section. Today that's **Analysis**; Trade and Automation come later.
- Each section is a **modular panel workspace modeled on Adobe Premiere Pro**. Users open panels, dock/tab/split/float them, pop them out to another monitor, and save arrangements as **workspaces** they can switch between instantly. Premiere Pro keyboard shortcuts work (e.g. `` ` `` maximizes the panel under the mouse).
- Desktop first. Mobile has a basic one-panel-at-a-time view.

## Main features

### Scores (0–100)
Every score runs from **0 (max bearish)** through **50 (neutral)** to **100 (max bullish)**, with labels: Strong Bear, Bear, Neutral, Bull, Strong Bull. Scores exist for:
- **the overall market**, plus separate Crypto and US Equities scores;
- **any asset** you type in;
- **groups of assets:** built-in sector groups (Crypto Majors, DeFi, Mega-cap Tech, Semiconductors, the 11 US sectors, Commodities and more) and groups you create.

Each score is calculated for three timeframes: **Scalp** (next 1–2 hours), **Intraday** (rest of the day) and **Swing** (higher-timeframe backdrop). Every score can be broken down to show *why* it is what it is.

### Technical analysis
The indicators and statistics professional desks use (trend, momentum, volatility, volume/flow, market structure), each checked against a reference library. They feed the scores and appear on charts.

### Fundamental analysis and Surge Mode
TCC continuously reads news and social sources and gives each story a **−100 to +100 impact number** for the assets it affects. When a major market asset (BTC, S&P 500, Nasdaq, VIX, the dollar, yields) moves sharply, **Surge Mode** searches harder for the cause and posts an **Event Card** naming the most likely explanation.

### Risk tools
Volatility forecasts, expected move, Value-at-Risk, correlations, and a position-size calculator that turns a stop distance into a position size. The **Risk / Position Sizer** panel shows how far an asset is likely to move over the timeframe, how much a position could lose, and how big the position should be for the risk you choose (with profit targets and a liquidation warning for leverage). The **Correlation Matrix** shows which assets in a group move together, which matters because holding five assets that all move together is really one bet.

### Forecast Tool (panel)
Ask questions about an asset's future price path:
1. Which comes first: a drop to X or a rise to Y?
2. After T hours, is price more likely below X or above Y?
3. How long until price reaches X?
4. How long until price reaches either X or Y?

Answers come as probabilities and time estimates with a confidence level. Several models are combined and checked against history, so a "70%" forecast should come true about 70% of the time. Forecasts can be saved to a journal and scored once their outcome is known.

### Panel types
Market Pulse, Group Heatmap, Watchlist / Screener, Price Chart, Technical Sentiment, Fundamental Sentiment, Scorecard, Derivatives, Breadth, News Feed, Economic Calendar, Alerts / Surge Log, Risk / Position Sizer, Correlation Matrix, Forecast, Forecast Journal.

## Status

| Area | Status |
|---|---|
| Foundation (monorepo, config system, database schema, worker, health checks) | **Built** (Phase 0) |
| App shell + panel & workspace system | **Built** (Phase 1; panel contents arrive in later phases) |
| Market data, live charts | **Built** (Phase 2: live crypto; US stocks once Alpaca keys are added) |
| Technical analysis | **Built** (Phase 3: indicator library, chart indicators, Technical Sentiment readings; TA score added in Phase 4) |
| Scores and groups | **Built** (Phase 4: asset/group/market scores on all timeframes, group editor, Market Pulse, Group Heatmap, Screener, Scorecard, Breadth, Derivatives; crypto live, US stocks once Alpaca keys are added) |
| Risk tools | **Built** (Phase 5: GARCH volatility and expected move, VaR/CVaR three ways, beta/correlation, performance stats, position sizer with liquidation check, Correlation Matrix; crypto live, US stocks once Alpaca keys are added) |
| News, sentiment, Surge Mode | **Built** (Phase 6: 10 news sources, story clustering and impact scores, the FA component in every score, crypto bellwether surge detection with Event Cards, economic calendar; LLM scoring once an Anthropic API key is added, US stock bellwethers once Alpaca keys are added) |
| Forecast Tool | **Built** (Phase 7: four questions over 15 minutes to 30 days, four blended models with a confidence label, a calibration report showing the blend beats the base rate on every question, levels drawn on linked charts and picked from them, a stop suggestion for the sizer, and a journal that scores saved forecasts automatically) |
| Polish and hardening | **Built** (Phase 8: a command palette that searches every asset and ranks results, per-panel crash isolation, Retry / stale / offline states, shared polling that pauses in background tabs, request limits and logging on the server, and a performance overlay with a 16-panel stress workspace) |
| Trade and Automation sections | Future (see `App Future Features To-do List.md`) |

TCC provides analysis and probabilities, not financial advice.
