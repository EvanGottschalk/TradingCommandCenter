// User-facing copy for the app shell and panel system.

export const TOP_BAR = {
  workspaceLabel: 'Workspace',
  modifiedHint: 'Modified (unsaved changes to this workspace)',
  windowMenu: 'Window',
  paletteButton: 'Search',
  storageLocalOnly: 'Local only',
  storageLocalOnlyHint:
    'The database is unreachable, so workspaces are saved in this browser only.',
} as const;

export const WORKSPACE_MENU = {
  saveChanges: 'Save Changes to this Workspace',
  saveAsNew: 'Save as New Workspace…',
  resetToSaved: 'Reset to Saved Layout',
  resetToFactory: 'Reset to Factory Layout',
  editWorkspaces: 'Edit Workspaces…',
  saveAsTitle: 'Save as New Workspace',
  nameLabel: 'Name',
  nameDefault: 'New Workspace',
  save: 'Save',
  cancel: 'Cancel',
  editTitle: 'Edit Workspaces',
  editHint:
    'Order sets the Alt+Shift+number shortcut. Hidden workspaces stay saved but leave the menu.',
  moveUp: 'Move up',
  moveDown: 'Move down',
  rename: 'Rename',
  remove: 'Delete',
  show: 'Show in menu',
  done: 'Done',
  nameTaken: 'A workspace with that name already exists.',
  nameRequired: 'Enter a name.',
  cannotDeleteLast: 'At least one workspace must remain.',
} as const;

export const WINDOW_MENU = {
  openHint: 'Opens a new panel next to the active frame',
} as const;

export const PANEL_MENU = {
  title: 'Panel menu',
  undock: 'Undock Panel',
  popOut: 'Pop Out to New Window',
  maximize: 'Maximize Panel',
  restore: 'Restore Panel',
  close: 'Close Panel',
  closeOthers: 'Close Other Panels in Group',
  linkColor: 'Link color',
  timeframe: 'Timeframe',
  popOutBlocked: 'Pop-out was blocked by the browser. Allow pop-ups for this site and try again.',
} as const;

export const PANEL_CHROME_TEXT = {
  closeTab: 'Close',
  subjectMarket: 'Market',
  subjectLabel: 'Subject',
  pickerSearch: 'Type a symbol (e.g. SOL) or group…',
  pickerMarket: 'Whole market',
  pickerGroups: 'Groups',
  pickerAssets: 'Assets',
  pickerUseTyped: 'Use',
  linkedTo: 'Linked:',
  placeholderTitle: 'Coming in Phase',
  placeholderBody:
    'This panel is wired into the workspace (subject, timeframe, link color, docking). Its live content is built in the phase shown above.',
  timeframeLabel: 'Timeframe',
  pickerSearching: 'Searching…',
} as const;

// Price Chart panel (Phase 2).
export const PRICE_CHART_TEXT = {
  loading: 'Loading candles…',
  intervalLabel: 'Interval',
  live: 'Live',
  connecting: 'Connecting…',
  offline: 'Live feed offline',
  offlineHint: 'History only. Start the worker (npm run dev) with Docker running for live prices.',
  stale: 'Showing cached candles (provider unreachable)',
  unknownSymbol: 'No market data for',
  equityKeysHint:
    'US stocks need an Alpaca data key: set ALPACA_API_KEY and ALPACA_API_SECRET in .env, then restart.',
  loadFailed: 'Could not load candles',
  retry: 'Retry',
  noData: 'No candles returned',
  legendOpen: 'O',
  legendHigh: 'H',
  legendLow: 'L',
  legendClose: 'C',
  legendVolume: 'V',
} as const;

// Symbols used when formatting numbers (apps/web/src/lib/market/format.ts).
export const NUMBER_TEXT = {
  noValue: '—', // Not enough history for a value
  percent: '%',
  sigma: 'σ',
  times: '×',
} as const;

// Price Chart indicator menu (Phase 3). Keys match CHART_OVERLAYS / CHART_PANES in
// config/indicators.ts.
export const CHART_INDICATOR_TEXT = {
  button: 'Indicators',
  overlaysHeading: 'On price',
  panesHeading: 'Below price',
  overlays: {
    ema: 'EMA 9 / 21 / 50 / 200',
    bollinger: 'Bollinger Bands',
    keltner: 'Keltner Channels',
    vwap: 'VWAP ±1σ ±2σ',
    supertrend: 'Supertrend',
    ichimoku: 'Ichimoku',
    pivots: 'Pivot points',
    supportResistance: 'Support / resistance',
  },
  panes: {
    rsi: 'RSI',
    macd: 'MACD',
    stochRsi: 'Stochastic RSI',
    adx: 'ADX / DMI',
    atr: 'ATR',
    obv: 'On-Balance Volume',
  },
  levelTitles: {
    pivot: 'P',
    pivotR1: 'R1',
    pivotR2: 'R2',
    pivotS1: 'S1',
    pivotS2: 'S2',
    support: 'S',
    resistance: 'R',
  },
} as const;

// Technical Sentiment panel (Phase 3: raw readings; the 0–100 score arrives in Phase 4).
export const TECHNICAL_TEXT = {
  loading: 'Computing readings…',
  notEnoughBars: 'Not enough history for readings yet',
  basedOn: (bars: number, interval: string) => `${bars} × ${interval} bars`,
  taScore: 'TA score',
  taScoreTitle: 'Technical score (0–100): trend, momentum, volume/flow and structure, weighted',
  componentScoreTitle: 'This component’s score (0–100) on the TA score’s timeframe',
  membersHeading: 'Members by TA score',
  memberColumns: { symbol: 'Symbol', ta: 'TA' },
  componentShort: { trend: 'Trend', momentum: 'Mom', volume: 'Vol', structure: 'Struct' } as Record<
    string,
    string
  >,
  aggregateNote: 'Liquidity-weighted average of the members’ components.',
  changesHeading: (bars: number) => `Changed in the last ${bars} bars:`,
  changeArrow: '→',
  noChanges: 'No signal changes',
  tallyTitle: 'Bullish / bearish / neutral readings',
  tallySeparator: '/',
  signals: { bullish: 'Bullish', bearish: 'Bearish', neutral: 'Neutral' },
  groups: {
    trend: 'Trend',
    momentum: 'Momentum',
    volatility: 'Volatility regime',
    volume: 'Volume / flow',
    structure: 'Structure',
    statistics: 'Statistical',
  },
  readings: {
    emaStack: 'EMA stack 9/21/50/200',
    priceVsEmas: 'Price above EMAs',
    macd: 'MACD 12/26/9',
    adx: 'ADX 14',
    supertrend: 'Supertrend 10/3',
    ichimoku: 'Ichimoku cloud',
    linregSlope: 'Regression slope 20',
    rsi: 'RSI 14',
    stochRsi: 'Stoch RSI %K',
    roc: 'Rate of change 10',
    willr: 'Williams %R 14',
    atr: 'ATR 14',
    bollinger: 'Bollinger bandwidth',
    keltner: 'Keltner 20/10/2',
    realizedVol: 'Realized vol (ann.)',
    vwap: 'VWAP',
    obv: 'OBV slope',
    mfi: 'MFI 14',
    cmf: 'Chaikin money flow 20',
    volumeProfile: 'Volume POC',
    pivots: 'Pivot',
    swings: 'Swing structure',
    supportResistance: 'Support / resistance',
    openingRange: 'Opening range',
    zscore: 'Z-score 20',
    hurst: 'Hurst exponent',
    autocorrelation: 'Return autocorrelation',
  } as Record<string, string>,
  // Short labels for Reading.detail keys.
  details: {
    ema9: 'EMA9',
    ema21: 'EMA21',
    ema50: 'EMA50',
    ema200: 'EMA200',
    total: 'of',
    signal: 'Sig',
    histogram: 'Hist',
    plusDi: '+DI',
    minusDi: '−DI',
    tenkan: 'Tenkan',
    kijun: 'Kijun',
    spanA: 'Span A',
    spanB: 'Span B',
    d: '%D',
    percent: '% of price',
    percentB: '%B',
    rank: 'Pctl',
    upper: 'Upper',
    lower: 'Lower',
    parkinson: 'Parkinson',
    garmanKlass: 'G-K',
    yangZhang: 'Y-Z',
    deviation: 'σ from VWAP',
    valueAreaHigh: 'VAH',
    valueAreaLow: 'VAL',
    r1: 'R1',
    r2: 'R2',
    s1: 'S1',
    s2: 'S2',
    lastHigh: 'Last high',
    lastLow: 'Last low',
    support: 'Support',
    supportTouches: 'touches',
    resistance: 'Resistance',
    resistanceTouches: 'touches',
    high: 'High',
    low: 'Low',
  } as Record<string, string>,
  states: {
    overbought: 'Overbought',
    oversold: 'Oversold',
    crossUp: 'Crossed up',
    crossDown: 'Crossed down',
    flipped: 'Flipped',
    trending: 'Trending',
    weakTrend: 'Weak trend',
    aboveCloud: 'Above cloud',
    belowCloud: 'Below cloud',
    inCloud: 'In cloud',
    expanded: 'Expanded',
    compressed: 'Compressed',
    squeeze: 'Squeeze',
    aboveValue: 'Above value area',
    belowValue: 'Below value area',
    inValue: 'In value area',
    higherHighs: 'Higher highs & lows',
    lowerLows: 'Lower highs & lows',
    mixed: 'Mixed',
    stretchedUp: 'Stretched up',
    stretchedDown: 'Stretched down',
    meanReverting: 'Mean-reverting',
    random: 'Random walk',
    momentum: 'Persistent',
  } as Record<string, string>,
} as const;

// Shared by the score panels (Phase 4).
export const SCORE_TEXT = {
  bands: {
    strongBear: 'Strong Bear',
    bear: 'Bear',
    neutral: 'Neutral',
    bull: 'Bull',
    strongBull: 'Strong Bull',
  } as Record<string, string>,
  components: {
    trend: 'Trend',
    momentum: 'Momentum',
    volume: 'Volume / flow',
    structure: 'Structure',
    derivatives: 'Derivatives',
    breadth: 'Breadth',
    crossAsset: 'Cross-asset',
    news: 'News',
  } as Record<string, string>,
  composites: { crypto: 'Crypto', equities: 'US Equities' } as Record<string, string>,
  market: 'Market',
  confidence: 'Confidence',
  confidenceTitle:
    'How much the components agree, scaled by the volatility regime and by how much data was available',
  coverage: (pct: number) => `${pct}% of inputs`,
  coverageTitle: 'Share of the score’s component weight that had data',
  updated: (ago: string) => `Updated ${ago}`,
  stale: 'stale',
  ago: (seconds: number) =>
    seconds < 60
      ? `${seconds}s ago`
      : seconds < 3600
        ? `${Math.round(seconds / 60)}m ago`
        : `${Math.round(seconds / 3600)}h ago`,
  loading: 'Loading scores…',
  noRedis:
    'Scores come from the worker through Redis. Start Docker (npm run infra:up) and the app with npm run dev.',
  waiting: 'Waiting for the worker’s first scores. Is it running? (npm run dev starts it.)',
  failed: 'Could not load scores.',
  retry: 'Retry',
  noScore: 'No score',
  needsEquities: 'Needs US equities data: add ALPACA_API_KEY and ALPACA_API_SECRET to .env',
  unavailableReasons: {
    unknown: 'Symbol not found at any provider',
    noProvider: 'No provider configured for it (US equities need Alpaca keys)',
    insufficientData: 'Not enough history',
    error: 'Provider error',
  } as Record<string, string>,
  notInUniverse: 'Not in any group: scored in the browser from its candles (no derivatives).',
  pendingPhase: (phase: number) => `Phase ${phase}`,
  noData: 'No data',
  notApplicable: 'n/a',
  historyTitle: (points: number, interval: string) => `Last ${points} × ${interval}`,
  sendHint: 'Click to send to this panel’s link color',
  linkFirst: 'Give this panel a link color to send selections to other panels',
} as const;

export const MARKET_PULSE_TEXT = {
  overall: 'Overall market',
  subScores: 'Sub-scores',
  advDec: (adv: number, dec: number) => `${adv} up · ${dec} down`,
} as const;

export const HEATMAP_TEXT = {
  group: 'Group',
  members: (scored: number, total: number) => `${scored}/${total}`,
  membersTitle: 'Members with a score / all members',
  editGroups: 'Edit groups…',
  sortTitle: 'Click to sort by this timeframe',
  sortDefault: 'Default order',
  hiddenUnavailable: (n: number) => `${n} groups without data are hidden.`,
  showAll: 'Show them',
  hideUnavailable: 'Hide groups without data',
  cellTitle: (group: string, tf: string, score: string, band: string, conf: string) =>
    `${group} · ${tf}: ${score} ${band} · confidence ${conf}`,
} as const;

export const SCREENER_TEXT = {
  columns: {
    symbol: 'Symbol',
    price: 'Price',
    change: 'Δ',
    score: 'Score',
    ta: 'TA',
    fa: 'FA',
    relVolume: 'Rel vol',
    expectedMove: 'Exp move',
    confidence: 'Conf',
  } as Record<string, string>,
  columnTitles: {
    change: 'Change over the timeframe’s window (1h on Scalp, 24h otherwise)',
    score: 'Composite score (0–100)',
    ta: 'Technical score',
    fa: 'Fundamental (news) score: decayed impact of the stories about this asset (50 = no news)',
    relVolume: 'Last closed bar’s volume vs the 20 before it',
    expectedMove: 'One-sigma move over the timeframe’s horizon',
    confidence: 'Score confidence',
  } as Record<string, string>,
  filter: 'Filter symbols…',
  direction: { all: 'All', bullish: 'Bullish', bearish: 'Bearish' } as Record<string, string>,
  screens: 'Screens',
  saveScreen: 'Save current screen…',
  screenName: 'Screen name',
  save: 'Save',
  cancel: 'Cancel',
  deleteScreen: 'Delete',
  noScreens: 'No saved screens',
  empty: 'No assets match',
  count: (shown: number, total: number) => `${shown} of ${total}`,
} as const;

export const SCORECARD_TEXT = {
  contributions: 'Contributions',
  columns: { component: 'Component', score: 'Score', weight: 'Weight', points: 'Points' },
  pointsTitle: 'Points this component adds to (or takes from) 50',
  missing: 'Not included',
  history: 'Score history',
  taScore: 'TA score',
  expectedMove: 'Expected move',
  regime: 'Volatility regime',
  regimeTitle: 'Bollinger bandwidth percentile: high = expanding volatility (raises confidence)',
} as const;

export const BREADTH_TEXT = {
  aboveVwap: 'Above VWAP',
  aboveEma: (period: number) => `Above EMA ${period}`,
  advanceDecline: 'Advance / decline',
  dispersion: 'Dispersion',
  dispersionTitle: 'Standard deviation of member scores (points): high = members disagree',
  history: 'Participation',
  members: 'Members',
  unchanged: (n: number) => `${n} unch.`,
} as const;

export const DERIVATIVES_TEXT = {
  funding: 'Funding (8h)',
  fundingAnnual: (pct: string) => `${pct} / yr`,
  nextFunding: (when: string) => `next in ${when}`,
  openInterest: 'Open interest',
  oiChange: (pct: string, bars: number) => `${pct} over ${bars} bars`,
  basis: 'Basis',
  basisTitle: 'Perpetual mark price vs spot index',
  price: 'Price',
  fundingHistory: 'Funding history',
  liquidations: 'Recent liquidations',
  longsLiquidated: 'Longs',
  shortsLiquidated: 'Shorts',
  noLiquidations: 'No recent liquidations',
  source: (venue: string, instrument: string) => `${venue.toUpperCase()} ${instrument}`,
  cryptoOnly: 'Derivatives data is for crypto assets.',
  noPerp: 'No perpetual futures market for this asset.',
  failed: 'Could not load derivatives data.',
  loading: 'Loading derivatives…',
} as const;

export const RISK_TEXT = {
  loading: 'Computing risk…',
  failed: 'Could not compute risk for this asset.',
  unknown: 'Asset not found at any provider.',
  needsEquities: SCORE_TEXT.needsEquities,
  insufficientData: 'Not enough price history for risk statistics.',
  assetOnly: 'Choose an asset.',
  horizon: (bars: number, interval: string, span: string) => `Next ${bars} × ${interval} (${span})`,
  /** A duration in seconds as 90m / 8h / 1.5h / 1d. */
  span: (sec: number) =>
    sec < 3600
      ? `${Math.round(sec / 60)}m`
      : sec < 86_400
        ? `${+(sec / 3600).toFixed(1)}h`
        : `${+(sec / 86_400).toFixed(1)}d`,
  // Volatility
  volatility: 'Volatility (annualized)',
  realized: (bars: number) => `Realized ${bars}`,
  realizedTitle: 'Close-to-close volatility of the last bars, annualized',
  forecast: 'GARCH forecast',
  forecastTitle: 'GARCH(1,1) forecast of the next bar’s volatility, annualized',
  forecastFallback: 'Realized (GARCH unavailable)',
  longRun: 'Long-run',
  longRunTitle: 'The level GARCH volatility reverts to (the sample volatility)',
  persistence: (p: string, halfLife: string) => `persistence ${p} · half-life ${halfLife} bars`,
  persistenceTitle: 'α + β: how long volatility shocks last. Half-life: bars for a shock to halve.',
  history: 'Volatility history',
  conditional: 'GARCH',
  realizedShort: 'Realized',
  // Expected move
  expectedMove: 'Expected move (1σ)',
  expectedMoveTitle:
    'One-sigma move over the horizon from the GARCH forecast (about 2 in 3 outcomes fall inside)',
  range: (low: string, high: string) => `${low} – ${high}`,
  // VaR
  varHeading: 'Value at Risk (long, over the horizon)',
  varTitle:
    'VaR: the loss not exceeded with this confidence. CVaR: the average loss when it is exceeded.',
  confidence: (pct: number) => `${pct}%`,
  methods: {
    historical: 'Historical',
    parametric: 'Parametric',
    filtered: 'Filtered hist.',
  } as Record<string, string>,
  methodTitles: {
    historical: 'Empirical distribution of past moves over the same horizon',
    parametric: 'Normal distribution with the GARCH forecast volatility',
    filtered: 'Past shocks, rescaled to today’s volatility and simulated through the GARCH model',
  } as Record<string, string>,
  var: 'VaR',
  cvar: 'CVaR',
  // Benchmarks + performance
  benchmarks: 'Benchmarks',
  correlation: 'Corr',
  beta: 'Beta',
  benchmarkMissing: 'no data',
  benchmarkTitle: (n: number) => `Over ${n} shared bars`,
  performance: (bars: number, interval: string) => `Performance (last ${bars} × ${interval})`,
  totalReturn: 'Return',
  sharpe: 'Sharpe',
  sortino: 'Sortino',
  maxDrawdown: 'Max drawdown',
  kelly: 'Kelly (½, capped)',
  kellyTitle:
    'Growth-optimal share of the account for a long position from past returns, halved and capped. Past returns are a weak guide: not advice.',
  // Sizer
  sizer: 'Position sizer',
  account: 'Account',
  riskPct: 'Risk %',
  side: 'Side',
  sides: { long: 'Long', short: 'Short' } as Record<string, string>,
  entry: 'Entry',
  entryLive: 'live',
  entryLiveTitle: 'Follows the latest price. Type a price to fix it.',
  useLive: 'Use live price',
  stop: 'Stop',
  stopModes: { atr: 'ATR ×', price: 'Price', percent: '%' } as Record<string, string>,
  atrValue: (atr: string, period: number) => `ATR ${period} = ${atr}`,
  leverage: 'Leverage',
  size: 'Size',
  units: 'units',
  notional: 'Notional',
  riskAmount: 'At risk',
  stopAt: (price: string, pct: string) => `${price} (${pct} away)`,
  margin: 'Margin',
  effectiveLeverage: (x: string) => `${x}× of account`,
  targets: 'Targets',
  target: (r: number) => `${r}R`,
  liquidation: 'Liquidation ≈',
  liquidationTitle:
    'Isolated-margin estimate (maintenance margin only; fees, funding and tiers make it come sooner)',
  positionVar: (pct: number) => `Position VaR ${pct}%`,
  positionVarTitle: 'Filtered-historical VaR of this position over the horizon',
  warnings: {
    stopWrongSide: 'The stop must be below entry for a long and above it for a short.',
    invalidInput: 'Enter an account size, risk % and prices above zero.',
    stopBeyondLiquidation:
      'The stop is beyond the liquidation price: you would be liquidated first.',
    exceedsAccount: 'The margin needed is more than the account.',
  },
  notAdvice: 'Estimates from past prices, not advice.',
} as const;

export const CORRELATION_TEXT = {
  loading: 'Computing correlations…',
  failed: 'Could not compute correlations.',
  groupNotFound: 'This group no longer exists.',
  tooFew: 'Fewer than two members have price data.',
  average: 'Average correlation',
  averageTitle: 'Mean of every pair’s correlation of returns',
  history: 'Average correlation over time',
  historyTitle: (window: number) => `Each point: mean pairwise correlation over ${window} bars`,
  window: 'Window',
  windowOption: (bars: number) => `${bars} bars`,
  order: 'Order',
  orders: { group: 'Group order', average: 'Most correlated first' } as Record<string, string>,
  cellTitle: (a: string, b: string, v: string, window: number, interval: string) =>
    `${a} × ${b}: ${v} (${window} × ${interval} returns)`,
  noOverlap: 'not enough shared history',
  legendNegative: '−1',
  legendZero: '0',
  legendPositive: '+1',
  unavailable: (list: string) => `No data: ${list}`,
  truncated: (n: number) => `${n} more members not shown`,
  marketBasket: 'Cross-asset basket',
} as const;

export const GROUP_EDITOR_TEXT = {
  title: 'Groups',
  newGroup: 'New group',
  builtIn: 'Built-in',
  edited: 'edited',
  custom: 'Custom',
  name: 'Name',
  members: 'Members',
  addMember: 'Add symbol…',
  hidden: 'Hide from heatmap and pickers',
  save: 'Save',
  saving: 'Saving…',
  reset: 'Restore default',
  delete: 'Delete group',
  confirmDelete: 'Click again to delete',
  close: 'Close',
  noDatabase: 'Group edits need the database (start Docker with npm run infra:up).',
  saveFailed: 'Could not save the group.',
  newGroupName: 'My group',
  empty: 'Select a group',
  maxMembers: (n: number) => `Up to ${n} members`,
} as const;

export const COMMAND_PALETTE_TEXT = {
  placeholder: 'Jump to an asset or group, open a panel, switch workspace…',
  sectionAssets: 'Send to active panel',
  sectionGroups: 'Groups',
  sectionPanels: 'Open panel',
  sectionWorkspaces: 'Switch workspace',
  noResults: 'No matches',
  sendAsset: 'Show',
  sectionActions: 'Actions',
  perfToggle: 'Toggle performance overlay',
  perfStress: 'Open perf stress workspace (16 panels)',
  sectionRecent: 'Recent',
  actionSettings: 'Open settings',
  actionShortcuts: 'Keyboard shortcuts',
  actionReset: 'Reset workspace to saved layout',
  actionMaximize: 'Maximize / restore active panel',
  actionFullScreen: 'Toggle full screen',
  actionUndo: 'Undo layout change',
  actionRedo: 'Redo layout change',
  actionForecast: (symbol: string) => `Forecast ${symbol}`,
  searching: 'Searching assets…',
} as const;

export const SHORTCUT_EDITOR_TEXT = {
  title: 'Keyboard Shortcuts',
  subtitle: 'Based on Adobe Premiere Pro defaults. Click a shortcut to change it.',
  record: 'Press keys…',
  reset: 'Reset',
  resetAll: 'Reset All to Defaults',
  close: 'Close',
  unassigned: '—',
  conflict: 'Already used by',
  reserved: 'The browser reserves this key; pick another.',
  premiereLabel: 'Premiere:',
  search: 'Search shortcuts…',
} as const;

export const SETTINGS_TEXT = {
  title: 'Settings',
  shortcutsHeading: 'Keyboard shortcuts',
  openShortcutEditor: 'Open Keyboard Shortcuts editor',
  groupsHeading: 'Asset groups',
  groupsBody: 'Rename built-in groups, change their members, hide them, or create your own.',
  openGroupEditor: 'Edit groups…',
  workspacesHeading: 'Workspaces',
  resetAllWorkspaces: 'Reset all workspaces to factory layouts',
  resetAllConfirm: 'Click again to confirm',
  resetDone: 'Workspaces reset.',
} as const;

export const MOBILE_TEXT = {
  choosePanel: 'Panel',
  desktopHint: 'Docking and workspaces editing are available on desktop.',
} as const;

export const EMPTY_WORKSPACE_TEXT = {
  title: 'Empty workspace',
  body: 'Open panels from the Window menu, or press Ctrl+K.',
} as const;

// News Feed, Fundamental Sentiment, Alerts / Surge Log (Phase 6).
export const NEWS_TEXT = {
  loading: 'Loading news…',
  noRedis:
    'News comes from the worker through Redis. Start Docker (npm run infra:up) and the app with npm run dev.',
  waiting: 'Waiting for the worker’s first news fetch. Is it running? (npm run dev starts it.)',
  failed: 'Could not load news.',
  empty: 'No stories match.',
  emptyAll: 'No stories yet. The first feeds arrive within a minute or two of the worker starting.',
  filter: 'Filter',
  filterPlaceholder: 'Search headlines…',
  minImpact: 'Impact ≥',
  minImpactOption: (v: number) => (v === 0 ? 'All' : `±${v}`),
  scopeAll: 'All',
  subjectOnly: 'Subject',
  subjectOnlyTitle:
    'Only stories about the panel’s subject (its asset, group members or market-wide news)',
  impactTitle: (impact: number, confidence: number) =>
    `Impact ${impact > 0 ? '+' : ''}${impact} (−100…+100), confidence ${Math.round(confidence * 100)}%`,
  sources: (n: number) => (n === 1 ? '1 source' : `${n} sources`),
  sourcesTitle: (names: string) => `Reported by: ${names}`,
  llmBadge: 'AI',
  llmBadgeTitle: 'Impact refined by the LLM scorer',
  scopes: { asset: 'Asset', sector: 'Sector', market: 'Market' } as Record<string, string>,
  categories: {
    regulation: 'Regulation',
    legal: 'Legal',
    security: 'Security',
    corporate: 'Corporate',
    adoption: 'Adoption',
    flows: 'Flows',
    earnings: 'Earnings',
    macro: 'Macro',
    price: 'Price action',
  } as Record<string, string>,
  open: 'Open article',
  sendTitle: (symbol: string) => `Show ${symbol} on this panel’s link color`,
  surgeModeOn: (symbols: string) => `Surge Mode · ${symbols}`,
  surgeModeTitle: 'Faster polling and targeted searches while a bellwether moves sharply',
  llmStatus: (spent: string, cap: string) => `LLM ${spent} / ${cap} today`,
  llmCapped: 'LLM cap reached: rule scores only',
  llmOff: 'Rule-based scoring',
  llmOffTitle: 'Set ANTHROPIC_API_KEY in .env to refine impact with an LLM (capped per day).',
  sourcesOk: (ok: number, total: number) => `${ok}/${total} feeds`,
  sourcesTitle2: (lines: string) => `Feeds:\n${lines}`,
  ago: (ms: number) => {
    const m = Math.max(0, Math.round(ms / 60_000));
    if (m < 1) return 'now';
    if (m < 60) return `${m}m`;
    const h = Math.round(m / 60);
    return h < 48 ? `${h}h` : `${Math.round(h / 24)}d`;
  },
} as const;

export const SURGE_TEXT = {
  cardTitle: (symbol: string, move: string) => `${symbol} ${move}`,
  simulated: 'Simulated',
  active: 'Surging',
  ended: 'Ended',
  window: '15m',
  zScore: (z: string) => `z ${z}`,
  volume: (v: string) => `vol ×${v}`,
  pending: 'Looking for the cause…',
  unexplained: 'No story explains this move yet.',
  cause: 'Likely cause',
  otherCandidates: 'Other candidates',
  method: { rules: 'Rules', llm: 'AI' } as Record<string, string>,
  confidence: (pct: number) => `${pct}% confidence`,
  logEmpty:
    'No surges yet. A surge opens when BTC or ETH moves more than 3σ in 15 minutes (or on a volume spike).',
  logEmptyDev: 'To test it: npm run surge:simulate -w @tcc/worker -- BTC -0.03',
  columns: {
    time: 'Time',
    symbol: 'Asset',
    move: 'Move',
    z: 'z',
    status: 'Status',
    cause: 'Cause',
  },
  showActiveOnly: 'Active',
  showAll: 'All',
  filterSimulated: 'Hide simulated',
} as const;

export const FUNDAMENTAL_TEXT = {
  score: 'FA score',
  scoreTitle:
    'News component of the score (0–100, 50 = no net news): decayed impact × confidence of the stories about the subject',
  noScore: 'No news score yet for this subject.',
  stories: 'Stories behind it',
  storiesEmpty: 'No stories about this subject in the last few days.',
  weight: 'Weight',
  weightTitle: 'Share of the story’s impact still counting after time decay',
  credibility: 'Credibility',
  confirmations: 'Confirmations',
  halfLife: (h: string) => `half-life ${h}`,
  hours: (h: number) => (h < 1 ? `${Math.round(h * 60)}m` : `${Math.round(h)}h`),
  bullishStories: 'Bullish',
  bearishStories: 'Bearish',
  net: 'Net',
} as const;

export const CALENDAR_TEXT = {
  loading: 'Loading calendar…',
  failed: 'Could not load the economic calendar.',
  empty: 'No events match the filters.',
  impact: 'Impact',
  impacts: { High: 'High', Medium: 'Medium', Low: 'Low', Holiday: 'Holiday' } as Record<
    string,
    string
  >,
  minImpact: { High: 'High', Medium: 'Med+', Low: 'All' } as Record<string, string>,
  currencies: 'Currencies',
  allCurrencies: 'All',
  defaultCurrencies: 'Majors',
  allDay: 'All day',
  forecast: 'Fcst',
  previous: 'Prev',
  forecastTitle: 'Forecast',
  previousTitle: 'Previous',
  past: 'done',
  countdown: (ms: number) => {
    const m = Math.round(ms / 60_000);
    if (m < 60) return `in ${m}m`;
    const h = Math.floor(m / 60);
    if (h < 24) return `in ${h}h ${m % 60}m`;
    return `in ${Math.floor(h / 24)}d ${h % 24}h`;
  },
  today: 'Today',
  tomorrow: 'Tomorrow',
  source: 'Forex Factory · this week',
} as const;

// Forecast and Forecast Journal panels (Phase 7; Plans/5 §5).
export const FORECAST_TEXT = {
  assetOnly: 'Choose an asset.',
  loading: 'Simulating…',
  waitingPrice: 'Waiting for the price…',
  failed: 'Could not compute the forecast.',
  unknown: 'Asset not found at any provider.',
  needsEquities: SCORE_TEXT.needsEquities,
  insufficientData: 'Not enough price history to forecast this asset.',
  noSession: 'The market has no trading session within the horizon.',
  horizonRange: 'Horizon must be between 15 minutes and 30 days.',
  questions: { q1: 'Q1', q2: 'Q2', q3: 'Q3', q4: 'Q4' } as Record<string, string>,
  questionTitles: {
    q1: 'Which is hit first: the lower or the upper level?',
    q2: 'After the horizon, is price at/below the lower level or at/above the upper level?',
    q3: 'How long until price reaches the target?',
    q4: 'How long until price reaches either level?',
  } as Record<string, string>,
  levelModes: { price: 'Price', percent: '%', atr: 'ATR' } as Record<string, string>,
  levelModeTitles: {
    price: 'Levels as prices',
    percent: 'Levels as % distance from the price',
    atr: 'Levels as multiples of ATR(14) on the forecast interval',
  } as Record<string, string>,
  units: { h: 'h', d: 'd' } as Record<string, string>,
  lower: 'Lower (X)',
  upper: 'Upper (Y)',
  atOrBelow: 'At/below (X)',
  atOrAbove: 'At/above (Y)',
  target: 'Target (X)',
  targetSignedTitle: 'Negative = below the price, positive = above',
  horizon: 'Horizon',
  maxWait: 'Within',
  pick: 'Pick',
  pickTitle: 'Click a price on a Price Chart with the same link color and asset',
  picking: 'Click a price on the linked chart…',
  pickNeedsLink: 'Give this panel a link color to pick levels on a chart',
  cancel: 'Cancel',
  save: 'Save to journal',
  saved: 'Forecast saved to the journal',
  saveFailed: 'Could not save: the journal needs the database',
  invalidLevels: {
    q1: 'The lower level must be below the price and the upper level above it.',
    q2: 'The lower level must be below the upper level.',
    q3: 'Enter a target different from the price.',
    q4: 'The lower level must be below the price and the upper level above it.',
  } as Record<string, string>,
  // Sentences
  sentence: {
    q1: (lo: string, up: string, h: string) => `Which is hit first within ${h}: ${lo} or ${up}?`,
    q2: (lo: string, up: string, h: string) => `In ${h}, will price be ≤ ${lo} or ≥ ${up}?`,
    q3: (t: string, h: string) => `How long until ${t}? (up to ${h})`,
    q4: (lo: string, up: string, h: string) => `How long until ${lo} or ${up}? (up to ${h})`,
  },
  // Results
  lowerFirst: 'Lower first',
  upperFirst: 'Upper first',
  neither: 'Neither',
  below: 'At/below X',
  between: 'Between',
  above: 'At/above Y',
  hitWithin: (h: string) => `Reached within ${h}`,
  eitherWithin: (h: string) => `Either within ${h}`,
  whichFirst: 'Which first',
  median: 'Median',
  medianTime: (t: string) => `median ${t}`,
  quantile: (q: number) => `${Math.round(q * 100)}th`,
  timeIfHit: 'Time to hit (if it hits)',
  never: '—',
  confidence: {
    high: 'High agreement',
    medium: 'Medium agreement',
    low: 'Low agreement',
  } as Record<string, string>,
  confidenceTitle: (sd: string, spread: string) =>
    `How much the models agree on the headline probability: standard deviation ${sd} pts, spread ${spread} pts`,
  models: {
    closedForm: 'Closed-form',
    monteCarlo: 'Monte Carlo',
    fhs: 'Filtered hist.',
    analog: 'Analogs',
    blend: 'Blend',
  } as Record<string, string>,
  modelTitles: {
    closedForm: 'Brownian motion on the GARCH volatility path (exact barrier formulas)',
    monteCarlo: 'GARCH(1,1) paths with Student-t shocks and time-of-day volatility',
    fhs: 'GARCH paths driven by this asset’s own past shocks (real tail shapes)',
    analog: 'What happened at past bars with the levels the same number of ATRs away',
  } as Record<string, string>,
  model: 'Model',
  weight: 'Weight',
  unavailable: 'n/a',
  analogSamples: (n: number) => `${n} past windows`,
  calibration: 'Backtest calibration',
  calibrationLine: (brier: string, base: string, n: number, date: string) =>
    `Brier ${brier} vs ${base} base rate · ${n} past questions · ${date}`,
  calibrationTitle:
    'Brier score of this question type in the backtest (lower is better); the base rate always forecasts the average frequency',
  noCalibration: 'No backtest yet: run npm run report:forecast',
  fan: 'Price paths',
  fanLegend: '5–95% · 25–75% · median',
  hitHistogram: 'When the first hit happens',
  targetHistogram: 'When the target is reached',
  terminalHistogram: 'Price at the horizon',
  reliability: 'Reliability (backtest)',
  reliabilityTitle:
    'When the model said p, how often it happened (diagonal = perfectly calibrated)',
  inputs: 'Inputs',
  inputRows: {
    interval: 'Interval',
    steps: (n: number, iv: string) => `${n} × ${iv}`,
    sigmaBar: 'σ next bar',
    sigmaHorizon: 'σ horizon',
    garch: 'GARCH α / β',
    nu: 'Student-t ν',
    seasonality: 'Time-of-day vol',
    bars: 'Bars fitted',
    computed: 'Computed in',
    on: 'on',
    off: 'off',
    normal: 'normal',
  },
  hover: (t: string) => `in ${t}`,
  spot: 'Price',
  levelTag: { lower: 'X', upper: 'Y', target: 'X' } as Record<string, string>,
  chartLevel: (tag: string, p: string) => `Forecast ${tag} ${p}`,
  sizerStop: (p: string, q: number) => `Forecast ${q}% at horizon: ${p}`,
  sizerStopTitle: 'From the linked Forecast panel’s simulated price distribution at its horizon',
  useAsStop: 'Use as stop',
  notAdvice: 'Probabilities from statistical models, not financial advice.',
  /** A duration in ms as 45m / 6.2h / 3.1d. */
  duration: (ms: number) =>
    ms < 3_600_000
      ? `${Math.max(1, Math.round(ms / 60_000))}m`
      : ms < 86_400_000
        ? `${+(ms / 3_600_000).toFixed(1)}h`
        : `${+(ms / 86_400_000).toFixed(1)}d`,
} as const;

export const JOURNAL_TEXT = {
  loading: 'Loading the journal…',
  noDatabase: 'The forecast journal needs the database (Docker + DATABASE_URL).',
  failed: 'Could not load the journal.',
  empty: 'No saved forecasts yet. Use Save to journal in a Forecast panel.',
  yours: 'Your forecasts',
  model: 'Model backtest',
  brier: 'Brier',
  baseRate: 'base rate',
  resolved: (n: number, open: number) => `${n} resolved · ${open} open`,
  noneResolved: 'None resolved yet',
  columns: {
    when: 'Saved',
    asset: 'Asset',
    question: 'Question',
    forecast: 'Forecast',
    result: 'Result',
  },
  headline: {
    q1: (up: string) => `${up} first`,
    q2: (up: string) => `≥ ${up} at end`,
    q3: (t: string) => `reaches ${t}`,
    q4: (lo: string, up: string) => `${lo} or ${up}`,
  },
  open: (left: string) => `open · ${left} left`,
  due: 'resolving…',
  happened: 'Yes',
  didNot: 'No',
  ambiguous: 'Both in one bar',
  after: (t: string) => `after ${t}`,
  delete: 'Delete',
  confirmDelete: 'Click again to delete',
  reopenTitle: 'Open this forecast in a Forecast panel',
  /** Backtest report history (Plans/7 §6). */
  history: {
    title: 'Backtest history',
    note: 'Blend Brier per question, newest first (lower is better). Hover for the base rate.',
    report: 'Report',
    question: (q: string) => q.toUpperCase(),
    cellTitle: (base: string, worse: boolean) =>
      `Base rate ${base}${worse ? ' (the model did not beat it)' : ''}`,
    rangeTag: 'κ',
    rangeTitle: 'Range adjustment on for this report',
  },
} as const;

/** Shared fetch states (Plans/6 §3.6). */
export const FETCH_STATE_TEXT = {
  retry: 'Retry',
  network: 'Could not reach the TCC server.',
  rateLimited: 'Too many requests; retrying shortly.',
  stale: 'Showing the last good data; retrying…',
  offline: 'Connection lost. Data is paused and will refresh when the server is reachable.',
} as const;

export const PANEL_ERROR_TEXT = {
  title: 'This panel hit an error',
  body: 'The rest of the workspace is unaffected.',
  reload: 'Reload panel',
} as const;

export const PERF_TEXT = {
  title: 'Performance',
  close: 'Close',
  fps: 'FPS (median)',
  p95Frame: 'Frame p95',
  longTasks: 'Long tasks / min',
  heap: 'JS heap',
  panels: 'Panels (visible / open)',
  liveSymbols: 'Live symbols',
  candleFeeds: 'Candle feeds',
  requests: 'Requests / min',
  sse: 'Live batches / s',
  topRoutes: 'Top routes (last minute)',
  ms: (v: number) => `${v.toFixed(1)} ms`,
  mb: (v: number) => `${v} MB`,
  waiting: 'Sampling…',
  unsupported: 'n/a',
} as const;
