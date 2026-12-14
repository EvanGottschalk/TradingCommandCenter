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
}

export const DEFAULT_GROUPS: readonly DefaultGroup[] = [
  {
    id: 'crypto-majors',
    name: 'Crypto Majors',
    members: ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT'],
  },
  {
    id: 'crypto-l1-l2',
    name: 'Crypto L1/L2',
    members: ['ETH', 'SOL', 'AVAX', 'SUI', 'APT', 'NEAR', 'ARB', 'OP', 'POL'],
  },
  { id: 'defi', name: 'DeFi', members: ['UNI', 'AAVE', 'SKY', 'LDO', 'CRV', 'JUP', 'PENDLE'] },
  { id: 'crypto-ai', name: 'Crypto AI / Compute', members: ['TAO', 'RENDER', 'FET', 'NEAR'] },
  { id: 'us-indices', name: 'US Indices', members: ['SPY', 'QQQ', 'IWM', 'DIA'] },
  {
    id: 'mega-cap-tech',
    name: 'Mega-cap Tech',
    members: ['AAPL', 'MSFT', 'NVDA', 'GOOGL', 'AMZN', 'META', 'TSLA'],
  },
  {
    id: 'semiconductors',
    name: 'Semiconductors',
    members: ['SMH', 'NVDA', 'AMD', 'AVGO', 'TSM', 'INTC', 'MU'],
  },
  { id: 'sector-technology', name: 'Technology (XLK)', members: ['XLK'] },
  { id: 'sector-financials', name: 'Financials (XLF)', members: ['XLF'] },
  { id: 'sector-energy', name: 'Energy (XLE)', members: ['XLE'] },
  { id: 'sector-health-care', name: 'Health Care (XLV)', members: ['XLV'] },
  { id: 'sector-consumer-discretionary', name: 'Consumer Discretionary (XLY)', members: ['XLY'] },
  { id: 'sector-consumer-staples', name: 'Consumer Staples (XLP)', members: ['XLP'] },
  { id: 'sector-industrials', name: 'Industrials (XLI)', members: ['XLI'] },
  { id: 'sector-materials', name: 'Materials (XLB)', members: ['XLB'] },
  { id: 'sector-utilities', name: 'Utilities (XLU)', members: ['XLU'] },
  { id: 'sector-real-estate', name: 'Real Estate (XLRE)', members: ['XLRE'] },
  { id: 'sector-communication', name: 'Communication Services (XLC)', members: ['XLC'] },
  { id: 'commodities', name: 'Commodities', members: ['GLD', 'SLV', 'USO', 'UNG', 'CPER'] },
  { id: 'rates-dollar', name: 'Rates & Dollar', members: ['TLT', 'IEF', 'SHY', 'UUP'] },
  { id: 'volatility', name: 'Volatility', members: ['VIX', 'VVIX', 'UVXY'] },
  {
    id: 'crypto-equities',
    name: 'Crypto-linked Equities',
    members: ['COIN', 'MSTR', 'HOOD', 'MARA', 'RIOT', 'IBIT'],
  },
];
// NOTE: the 11 GICS sector groups hold only their ETF for now; top holdings are added in Phase 4.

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
