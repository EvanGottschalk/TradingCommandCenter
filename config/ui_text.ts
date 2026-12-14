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
  assetsOnly:
    'Technical readings work on a single asset for now. Group and market readings arrive with scoring in Phase 4.',
  basedOn: (bars: number, interval: string) => `${bars} × ${interval} bars`,
  scorePending: 'TA score: Phase 4',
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

export const COMMAND_PALETTE_TEXT = {
  placeholder: 'Jump to an asset or group, open a panel, switch workspace…',
  sectionAssets: 'Send to active panel',
  sectionGroups: 'Groups',
  sectionPanels: 'Open panel',
  sectionWorkspaces: 'Switch workspace',
  noResults: 'No matches',
  sendAsset: 'Show',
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
