// Asset registry settings and default groups (Plans/1 - Initial Development Plan.md §5.3).
// Used by packages/data/src/schema.ts (asset_class enum), the panel subject picker and, from
// Phase 4, the group seeding/scoring.

export const ASSET_CLASSES = [
  'crypto',
  'equity',
  'etf',
  'index',
  'commodity',
  'rate',
  'fx',
  'volatility',
] as const;

export type AssetClass = (typeof ASSET_CLASSES)[number];

export interface DefaultGroup {
  id: string; // slug, stable; stored in panel subjects and asset_groups.slug
  name: string;
  members: readonly string[];
  /**
   * The provider class its members are listed under (Alpaca lists ETFs as equities). A member
   * symbol resolves only within this class, so e.g. META / DIA never match same-named crypto
   * tokens on Coinbase.
   */
  memberClass: 'crypto' | 'equity';
}

export const DEFAULT_GROUPS: readonly DefaultGroup[] = [
  {
    id: 'crypto-majors',
    name: 'Crypto Majors',
    members: ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT'],
    memberClass: 'crypto',
  },
  {
    id: 'crypto-l1-l2',
    name: 'Crypto L1/L2',
    members: ['ETH', 'SOL', 'AVAX', 'SUI', 'APT', 'NEAR', 'ARB', 'OP', 'POL'],
    memberClass: 'crypto',
  },
  {
    id: 'defi',
    name: 'DeFi',
    members: ['UNI', 'AAVE', 'SKY', 'LDO', 'CRV', 'JUP', 'PENDLE'],
    memberClass: 'crypto',
  },
  {
    id: 'crypto-ai',
    name: 'Crypto AI / Compute',
    members: ['TAO', 'RENDER', 'FET', 'NEAR'],
    memberClass: 'crypto',
  },
  {
    id: 'us-indices',
    name: 'US Indices',
    members: ['SPY', 'QQQ', 'IWM', 'DIA'],
    memberClass: 'equity',
  },
  {
    id: 'mega-cap-tech',
    name: 'Mega-cap Tech',
    members: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA'],
    memberClass: 'equity',
  },
  {
    id: 'semiconductors',
    name: 'Semiconductors',
    members: ['SMH', 'NVDA', 'AMD', 'AVGO', 'TSM', 'INTC', 'MU'],
    memberClass: 'equity',
  },
  { id: 'sector-technology', name: 'Technology (XLK)', members: ['XLK'], memberClass: 'equity' },
  { id: 'sector-financials', name: 'Financials (XLF)', members: ['XLF'], memberClass: 'equity' },
  { id: 'sector-energy', name: 'Energy (XLE)', members: ['XLE'], memberClass: 'equity' },
  { id: 'sector-health-care', name: 'Health Care (XLV)', members: ['XLV'], memberClass: 'equity' },
  {
    id: 'sector-consumer-discretionary',
    name: 'Consumer Discretionary (XLY)',
    members: ['XLY'],
    memberClass: 'equity',
  },
  {
    id: 'sector-consumer-staples',
    name: 'Consumer Staples (XLP)',
    members: ['XLP'],
    memberClass: 'equity',
  },
  { id: 'sector-industrials', name: 'Industrials (XLI)', members: ['XLI'], memberClass: 'equity' },
  { id: 'sector-materials', name: 'Materials (XLB)', members: ['XLB'], memberClass: 'equity' },
  { id: 'sector-utilities', name: 'Utilities (XLU)', members: ['XLU'], memberClass: 'equity' },
  {
    id: 'sector-real-estate',
    name: 'Real Estate (XLRE)',
    members: ['XLRE'],
    memberClass: 'equity',
  },
  {
    id: 'sector-communication',
    name: 'Communication Services (XLC)',
    members: ['XLC'],
    memberClass: 'equity',
  },
  {
    id: 'commodities',
    name: 'Commodities',
    members: ['GLD', 'SLV', 'USO', 'UNG', 'CPER'],
    memberClass: 'equity',
  },
  {
    id: 'rates-dollar',
    name: 'Rates & Dollar',
    members: ['TLT', 'IEF', 'SHY', 'UUP'],
    memberClass: 'equity',
  },
  { id: 'volatility', name: 'Volatility', members: ['VIX', 'VVIX', 'UVXY'], memberClass: 'equity' },
  {
    id: 'crypto-equities',
    name: 'Crypto-linked Equities',
    members: ['COIN', 'MSTR', 'HOOD', 'MARA', 'RIOT', 'IBIT'],
    memberClass: 'equity',
  },
];
// NOTE: the 11 GICS sector groups hold only their ETF for now. Their top holdings are equities,
// which need the Alpaca keys; add them here (or in the app's group editor) once equities are live.

/** User groups (Group editor, /api/groups). */
export const GROUP_LIMITS = {
  maxCustomGroups: 50,
  maxMembers: 40,
  nameMaxLength: 40,
  customSlugPrefix: 'custom-', // Custom group ids: custom-<8 hex chars>
} as const;

// Asset symbols offered as quick picks in the subject picker until the asset registry (Phase 2) exists.
export const QUICK_PICK_ASSETS = [
  'BTC',
  'ETH',
  'SOL',
  'SPY',
  'QQQ',
  'NVDA',
  'AAPL',
  'TSLA',
] as const;
