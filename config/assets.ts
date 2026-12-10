// Asset registry settings. Used by packages/data/src/schema.ts (asset_class enum).
// Default sector groups and their members are added here in Phase 4 (see Plans/1 - Initial Development Plan.md §5.3).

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
