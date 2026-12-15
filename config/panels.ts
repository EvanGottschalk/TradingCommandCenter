// Panel type registry metadata (docs/dev_notes/Features/1 - Panel & Workspace System.md §3.2).
// The React component for each type is registered in apps/web/src/components/panels/registry.tsx.

export const PANEL_GROUPS = {
  overview: 'Overview',
  deepDive: 'Deep Dive',
  news: 'News & Events',
  risk: 'Risk',
  forecast: 'Forecast',
} as const;

export type PanelGroupId = keyof typeof PANEL_GROUPS;
export type SubjectKind = 'market' | 'group' | 'asset';

export interface PanelTypeConfig {
  title: string;
  icon: string; // icon id, see apps/web/src/components/ui/icons.tsx
  group: PanelGroupId;
  description: string;
  /** Show the subject chip (false for panels that always cover the whole market). */
  subjectChip: boolean;
  /** Subject kinds this panel accepts. The first is the default kind. */
  subjectKinds: readonly SubjectKind[];
  /** Show the timeframe chip. */
  usesTimeframe: boolean;
  /** Can take part in link colors. */
  linkable: boolean;
  /** Shift+N focus slot (1–9), if any. */
  shiftSlot?: number;
  minWidth: number;
  minHeight: number;
  /** Development phase in which the panel's real content is built. */
  buildPhase: number;
}

export const PANEL_TYPES = {
  marketPulse: {
    title: 'Market Pulse',
    icon: 'pulse',
    group: 'overview',
    description:
      'Overall market score (0–100) per timeframe, Crypto and US Equities sub-scores, and a score sparkline.',
    subjectChip: false,
    subjectKinds: ['market'],
    usesTimeframe: true,
    linkable: true,
    minWidth: 220,
    minHeight: 140,
    buildPhase: 4,
  },
  groupHeatmap: {
    title: 'Group Heatmap',
    icon: 'heatmap',
    group: 'overview',
    description:
      'Groups × timeframes grid colored by score. Clicking a cell sends that group to the link color.',
    subjectChip: false,
    subjectKinds: ['market'],
    usesTimeframe: false,
    linkable: true,
    shiftSlot: 6,
    minWidth: 260,
    minHeight: 180,
    buildPhase: 4,
  },
  screener: {
    title: 'Watchlist / Screener',
    icon: 'table',
    group: 'overview',
    description:
      'Sortable, filterable asset table: price, % change, TA/FA/composite score, relative volume, expected move.',
    subjectChip: true,
    subjectKinds: ['market', 'group'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 7,
    minWidth: 300,
    minHeight: 180,
    buildPhase: 4,
  },
  priceChart: {
    title: 'Price Chart',
    icon: 'chart',
    group: 'deepDive',
    description:
      'Candles, indicators, key levels, news markers, and levels from linked Forecast panels.',
    subjectChip: true,
    subjectKinds: ['asset'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 1,
    minWidth: 320,
    minHeight: 200,
    buildPhase: 2,
  },
  technicalSentiment: {
    title: 'Technical Sentiment',
    icon: 'gauge',
    group: 'deepDive',
    description:
      'TA score and its components (trend, momentum, volume/flow, structure) with indicator readings; for groups and the market, members ranked by TA score.',
    subjectChip: true,
    subjectKinds: ['asset', 'group', 'market'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 2,
    minWidth: 260,
    minHeight: 180,
    buildPhase: 3,
  },
  fundamentalSentiment: {
    title: 'Fundamental Sentiment',
    icon: 'news',
    group: 'deepDive',
    description:
      'FA score and the stories behind it: ± impact, decayed weight, source credibility and confirmations.',
    subjectChip: true,
    subjectKinds: ['asset', 'group', 'market'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 3,
    minWidth: 260,
    minHeight: 180,
    buildPhase: 6,
  },
  scorecard: {
    title: 'Scorecard',
    icon: 'scorecard',
    group: 'deepDive',
    description: 'The composite score explained: weighted contributions, confidence and history.',
    subjectChip: true,
    subjectKinds: ['asset', 'group', 'market'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 4,
    minWidth: 240,
    minHeight: 180,
    buildPhase: 4,
  },
  derivatives: {
    title: 'Derivatives',
    icon: 'derivatives',
    group: 'deepDive',
    description: 'Crypto funding rates, open interest vs price, basis and liquidations.',
    subjectChip: true,
    subjectKinds: ['asset'],
    usesTimeframe: true,
    linkable: true,
    minWidth: 260,
    minHeight: 160,
    buildPhase: 4,
  },
  breadth: {
    title: 'Breadth',
    icon: 'breadth',
    group: 'deepDive',
    description: 'Group/market participation: % above VWAP/EMAs, advance/decline, dispersion.',
    subjectChip: true,
    subjectKinds: ['group', 'market'],
    usesTimeframe: true,
    linkable: true,
    minWidth: 240,
    minHeight: 160,
    buildPhase: 4,
  },
  newsFeed: {
    title: 'News Feed',
    icon: 'feed',
    group: 'news',
    description: 'Live news stream with ± impact numbers; Surge Mode Event Cards pinned on top.',
    subjectChip: true,
    subjectKinds: ['market', 'group', 'asset'],
    usesTimeframe: false,
    linkable: true,
    shiftSlot: 5,
    minWidth: 260,
    minHeight: 200,
    buildPhase: 6,
  },
  economicCalendar: {
    title: 'Economic Calendar',
    icon: 'calendar',
    group: 'news',
    description:
      'Upcoming scheduled events (CPI, FOMC, earnings) with countdowns and expected impact.',
    subjectChip: false,
    subjectKinds: ['market'],
    usesTimeframe: false,
    linkable: false,
    minWidth: 240,
    minHeight: 160,
    buildPhase: 6,
  },
  alertsSurgeLog: {
    title: 'Alerts / Surge Log',
    icon: 'alert',
    group: 'news',
    description: 'Surge Mode history with attributed causes, plus your own alerts.',
    subjectChip: false,
    subjectKinds: ['market'],
    usesTimeframe: false,
    linkable: true,
    minWidth: 240,
    minHeight: 160,
    buildPhase: 6,
  },
  riskSizer: {
    title: 'Risk / Position Sizer',
    icon: 'shield',
    group: 'risk',
    description:
      'Expected move, a position sizer (stop distance → size, R targets, liquidation check), GARCH volatility, VaR/CVaR, beta and performance stats.',
    subjectChip: true,
    subjectKinds: ['asset'],
    usesTimeframe: true,
    linkable: true,
    shiftSlot: 9,
    minWidth: 240,
    minHeight: 180,
    buildPhase: 5,
  },
  correlationMatrix: {
    title: 'Correlation Matrix',
    icon: 'matrix',
    group: 'risk',
    description:
      'Correlations of returns across a group (or a cross-asset basket for the market), and how the average has changed.',
    subjectChip: true,
    subjectKinds: ['group', 'market'],
    usesTimeframe: true,
    linkable: true,
    minWidth: 280,
    minHeight: 220,
    buildPhase: 5,
  },
  forecast: {
    title: 'Forecast',
    icon: 'forecast',
    group: 'forecast',
    description:
      'Ask which price is hit first, where price will be after T hours, or how long until a level is reached.',
    subjectChip: true,
    subjectKinds: ['asset'],
    usesTimeframe: false,
    linkable: true,
    shiftSlot: 8,
    minWidth: 280,
    minHeight: 200,
    buildPhase: 7,
  },
  forecastJournal: {
    title: 'Forecast Journal',
    icon: 'journal',
    group: 'forecast',
    description: 'Saved forecasts, how they turned out, and your running calibration.',
    subjectChip: false,
    subjectKinds: ['market'],
    usesTimeframe: false,
    linkable: true,
    minWidth: 260,
    minHeight: 180,
    buildPhase: 7,
  },
} as const satisfies Record<string, PanelTypeConfig>;

export type PanelTypeId = keyof typeof PANEL_TYPES;

// Asset used when a panel that needs an asset is opened without one.
export const DEFAULT_ASSET_SYMBOL = 'BTC';
