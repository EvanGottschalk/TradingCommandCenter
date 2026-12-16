// Sizes, timings and other UI numbers for the app shell and panel system.

export const SHELL = {
  railWidth: 56, // Left rail width (px)
  railIconSize: 20, // Rail icon size (px)
  topBarHeight: 40, // Section top bar height (px)
} as const;

export const PANEL_CHROME = {
  headerHeight: 30, // Panel header bar (subject/timeframe/link/menu) height (px)
  tabIconSize: 13, // Icon in the dockview tab (px)
  headerIconSize: 14, // Icons in the panel header (px)
  linkDotSize: 10, // Link color dot diameter (px)
  tabsHeight: 30, // dockview tab strip height (px)
  tabFontSize: 12, // dockview tab font size (px)
  gap: 3, // Space between frames (px)
  borderRadius: 4, // Frame corner radius (px)
} as const;

export const MENUS = {
  width: 240, // Default dropdown width (px)
  wideWidth: 300, // Window menu / subject picker width (px)
  itemHeight: 28, // Menu row height (px)
} as const;

export const FLOATING_PANEL = {
  width: 520, // Size of a panel when undocked (px)
  height: 360,
} as const;

// Empty HTML page dockview opens for "Pop Out to New Window" (apps/web/public/popout.html).
export const POPOUT_URL = '/popout.html';

export const PERSISTENCE = {
  autosaveDebounceMs: 400, // Debounce before saving the live (unsaved) layout locally
  serverSaveDebounceMs: 800, // Debounce before syncing saved workspaces/preferences to the server
  storagePrefix: 'tcc:', // localStorage key prefix
} as const;

// Price Chart panel (lightweight-charts) sizing/behavior. Colors come from config/theme.ts.
export const PRICE_CHART = {
  zoomStep: 1.25, // Bar-spacing multiplier for = / - (Premiere Timeline zoom keys)
  minBarSpacing: 1,
  maxBarSpacing: 60,
  rightOffsetBars: 6, // Empty bars kept right of the last candle
  initialVisibleBars: 150, // Bars shown when a chart (re)loads
  volumeScaleTopMargin: 0.8, // Volume histogram occupies the bottom 20%
  candleScaleMargins: { top: 0.08, bottom: 0.22 }, // Candles stay clear of the volume band
  volumeOpacityHex: '66', // Appended to the up/down color for volume bars
  gridOpacityHex: '55', // Appended to the border color for grid lines
  searchDebounceMs: 200, // Subject picker symbol search
  indicatorPaneStretch: 0.35, // Each indicator pane's height relative to the price pane (1)
  indicatorThrottleMs: 500, // Recompute live indicator values at most this often
  maxLiveBars: 3000, // Oldest bars are dropped from memory past this while streaming
  feedLingerMs: 30_000, // A shared candle feed stays open this long after its last panel leaves
} as const;

export const NUMBER_FORMAT = {
  compactFrom: 10_000, // Plain numbers at or above this magnitude show as 12.3K / 4.5M
  minSignificant: 3, // Price-unit readings smaller than the price precision keep this many digits
} as const;

// Technical Sentiment panel.
export const TECHNICAL_PANEL = {
  recomputeThrottleMs: 1000, // Live readings refresh at most this often
  compactWidth: 420, // Below this panel width, readings show without the detail column
  tallyBar: { width: 64, height: 4 }, // Bullish/neutral/bearish bar in the panel header (px)
  groupTallyBar: { width: 40, height: 3 }, // Same, next to each group heading (px)
  changesMaxHeight: 52, // "Changed in the last N bars" strip scrolls beyond this (px, ~3 lines)
} as const;

// Score panels (Market Pulse, Group Heatmap, Screener, Scorecard, Breadth, Derivatives).
export const SCORE_UI = {
  pollMs: 15_000, // /api/scores is polled this often while a score panel is visible
  /** Score distance from 50 at which a heatmap cell reaches the full bullish/bearish color. */
  heatmapFullAt: 30,
  heatmapMinAlphaPct: 18, // Color strength (%) of a cell just off neutral
  sparkHeight: 28, // Sparklines in tiles and tables (px)
  chartHeight: 90, // History charts in Scorecard / Breadth / Derivatives (px)
  scoreBarHeight: 6, // 0–100 bars (px)
  tableRowHeight: 26, // Screener rows (px)
  compactWidth: 360, // Below this width panels drop secondary columns
  staleAfterMs: 20 * 60_000, // A snapshot older than this shows a "stale" marker
  derivativesPollMs: 30_000, // Derivatives panel refresh
  liquidationRows: 12, // Recent liquidations listed
  groupMembersShown: 40, // Members listed in Breadth / group Technical Sentiment
} as const;

// Risk / Position Sizer and Correlation Matrix panels (Phase 5).
export const RISK_UI = {
  inputDebounceMs: 250, // Sizer inputs are saved to panel settings after typing pauses this long
  matrixCellMin: 18, // Smallest matrix cell (px); below it the matrix scrolls
  matrixCellMax: 56, // Largest matrix cell (px)
  matrixNumbersFrom: 34, // Cells at least this wide print their value
  matrixLabelWidth: 52, // Row-label column (px)
  matrixGutter: 24, // Horizontal padding around the matrix (px)
  matrixDarkTextFrom: 0.6, // |correlation| at which a cell's number switches to dark text
  /** Correlation magnitude at which a cell reaches the full pole color. */
  matrixFullAt: 1,
  matrixMinMixPct: 12, // Color strength (%) of a cell just off zero
} as const;

// Forecast and Forecast Journal panels (Phase 7; Plans/5 §5).
export const FORECAST_UI = {
  /** A new Forecast panel's question (levels as % distances from the price, so any asset works). */
  defaults: {
    question: 'q1',
    levelMode: 'percent',
    lower: '3',
    upper: '3',
    target: '-3', // Q3: signed (below the price when negative)
    horizonValue: '24',
    horizonUnit: 'h',
  } as const,
  inputDebounceMs: 500, // Inputs are applied (and saved) after typing pauses this long
  /** %/ATR levels are converted at the price captured when inputs change and refreshed this often. */
  anchorRefreshMs: 60_000,
  /** Size steps: below `medium` only the headline; from `large` the charts. */
  medium: { width: 360, height: 300 },
  large: { width: 620, height: 520 },
  fanHeight: 200,
  histogramHeight: 110,
  reliabilitySize: 150,
  calibrationPollMs: 10 * 60_000,
  journalRowsShown: 200,
  /** Journal: minimum resolved entries before your reliability chart is drawn. */
  journalReliabilityFrom: 5,
} as const;

// News Feed, Fundamental Sentiment, Economic Calendar and Alerts / Surge Log panels (Phase 6).
export const NEWS_UI = {
  pollMs: 15_000, // /api/news is polled this often while a news panel is visible
  feedRows: 120, // Stories listed in the News Feed
  fundamentalStories: 12, // Stories listed in Fundamental Sentiment
  /** Surge cards stay pinned at the top of the News Feed this long after the surge ends. */
  pinEndedForMs: 60 * 60_000,
  /** |impact| at which the impact chip reaches full color. */
  impactFullAt: 60,
  impactMinMixPct: 22,
  minImpactOptions: [0, 10, 25, 50] as const,
  calendarPollMs: 5 * 60_000,
  surgeLogRows: 50,
  compactWidth: 380,
} as const;

// Layout undo/redo (Ctrl+Z / Ctrl+Shift+Z) in the panel workspace.
export const LAYOUT_HISTORY = {
  maxSteps: 50, // Oldest layout snapshots are dropped beyond this
} as const;

// Below this width the mobile one-panel-at-a-time view is used instead of docking.
export const MOBILE_BREAKPOINT_PX = 768;

export const DIALOGS = {
  width: 480, // Default dialog width (px)
  wideWidth: 720, // Shortcut editor width (px)
} as const;

export const TOAST = {
  durationMs: 4000, // How long a toast stays visible
} as const;

export const COMMAND_PALETTE = {
  width: 560, // Palette width (px)
  maxResults: 12, // Max results shown per query
  perSection: 6, // Max results per section while searching
  recentCount: 6, // Recently run items shown on an empty query
  searchDebounceMs: 150, // Delay before the full asset search runs
  // A typed ticker that matched nothing known (e.g. "PEPE") still offers "Show PEPE", ranked
  // below every real match so it never beats an action or panel the query names.
  typedGuessScore: 150,
} as const;
