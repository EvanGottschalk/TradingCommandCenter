// News pipeline (Plans/4 - Phase 6 News & Surge Mode Design.md; Plan 1 §4.2, §5.4).
// Used by packages/core/src/news/*, the worker's news service and LLM scorer, the web's
// /api/news and /api/calendar routes, and the news panels.

import type { AssetClass } from './assets';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export type NewsScope = 'asset' | 'sector' | 'market';
export type NewsSourceKind = 'crypto' | 'markets' | 'official' | 'search';

/** Sent with every news request (no personal details). */
export const NEWS_USER_AGENT = 'Mozilla/5.0 (compatible; TCC-dev/0.1)';

export interface NewsSource {
  id: string;
  name: string;
  url: string;
  kind: NewsSourceKind;
  /** 0–1: how much a story from here is trusted (confidence, cluster representative). */
  credibility: number;
  pollMs: number;
  /** Stories default to this scope when nothing more specific is found. */
  defaultScope?: NewsScope;
  /** Asset classes the source mostly covers (sector-scope stories apply to these). */
  sectors: readonly AssetClass[];
}

// Keyless RSS feeds (all probed 2026-12-14 with NEWS_USER_AGENT). CoinDesk (429), Yahoo (404),
// BLS (403) and Reddit (403) were dropped.
export const NEWS_SOURCES: readonly NewsSource[] = [
  {
    id: 'cointelegraph',
    name: 'Cointelegraph',
    url: 'https://cointelegraph.com/rss',
    kind: 'crypto',
    credibility: 0.65,
    pollMs: 90_000,
    sectors: ['crypto'],
  },
  {
    id: 'decrypt',
    name: 'Decrypt',
    url: 'https://decrypt.co/feed',
    kind: 'crypto',
    credibility: 0.65,
    pollMs: 90_000,
    sectors: ['crypto'],
  },
  {
    id: 'theblock',
    name: 'The Block',
    url: 'https://www.theblock.co/rss.xml',
    kind: 'crypto',
    credibility: 0.75,
    pollMs: 90_000,
    sectors: ['crypto'],
  },
  {
    id: 'bitcoinmagazine',
    name: 'Bitcoin Magazine',
    url: 'https://bitcoinmagazine.com/.rss/full/',
    kind: 'crypto',
    credibility: 0.6,
    pollMs: 120_000,
    sectors: ['crypto'],
  },
  {
    id: 'cnbc-top',
    name: 'CNBC',
    url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html',
    kind: 'markets',
    credibility: 0.8,
    pollMs: 60_000,
    sectors: ['equity', 'etf', 'index'],
  },
  {
    id: 'cnbc-markets',
    name: 'CNBC Markets',
    url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html',
    kind: 'markets',
    credibility: 0.8,
    pollMs: 60_000,
    sectors: ['equity', 'etf', 'index'],
  },
  {
    id: 'marketwatch',
    name: 'MarketWatch',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',
    kind: 'markets',
    credibility: 0.75,
    pollMs: 90_000,
    sectors: ['equity', 'etf', 'index'],
  },
  {
    id: 'fed',
    name: 'Federal Reserve',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    kind: 'official',
    credibility: 1,
    pollMs: 120_000,
    defaultScope: 'market',
    sectors: ['equity', 'etf', 'index', 'crypto', 'rate', 'fx'],
  },
  {
    id: 'sec',
    name: 'SEC',
    url: 'https://www.sec.gov/news/pressreleases.rss',
    kind: 'official',
    credibility: 0.95,
    pollMs: 120_000,
    sectors: ['equity', 'etf', 'crypto'],
  },
  {
    id: 'ofac',
    name: 'Treasury OFAC',
    url: 'https://home.treasury.gov/system/files/126/ofac.xml',
    kind: 'official',
    credibility: 0.95,
    pollMs: 120_000,
    sectors: ['crypto', 'fx'],
  },
];

/** Targeted search used in Surge Mode (one query per surging symbol). */
export const NEWS_SEARCH = {
  id: 'google-news',
  name: 'Google News',
  credibility: 0.55,
  url: (query: string) =>
    `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`,
  /** The query adds this so results stay recent. */
  recencySuffix: ' when:1d',
  pollMs: 45_000,
} as const;

export const NEWS = {
  requestTimeoutMs: 10_000,
  /** A source that fails waits this long × 2^failures (capped) before the next try. */
  failureBackoffMs: 60_000,
  failureBackoffMaxMs: 30 * MINUTE,
  /** Items older than this are ignored on fetch and pruned from memory. */
  retentionMs: 72 * HOUR,
  /** Items published more than this far in the future (bad clocks) are clamped to fetch time. */
  maxFutureSkewMs: 5 * MINUTE,
  titleMaxLength: 300,
  summaryMaxLength: 400,
  /** Stagger between source polls at startup. */
  startupStaggerMs: 1_500,
  /** How often the feed is republished to Redis (also after every new batch). */
  publishMs: 30_000,
  /** Clusters sent to the web (most recent first). */
  feedClusters: 250,
  /** Items listed per cluster in the feed. */
  feedItemsPerCluster: 6,
  /** Surge events kept in the feed. */
  feedSurges: 50,
  redisFeedKey: 'tcc:news:feed',
  redisChannel: 'tcc:news:updated',
  feedTtlSec: 3600,
  /** Bars before the pipeline covered them have no news value (honest coverage). Feeds deliver
   *  roughly this much history on the first fetch, so coverage starts this far back at most. */
  maxBackfillMs: 24 * HOUR,
} as const;

// ---------------------------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------------------------
/** Words that name an asset (matched case-insensitively as whole words). */
export const ENTITY_ALIASES: Readonly<Record<string, readonly string[]>> = {
  BTC: ['bitcoin', 'btc', 'satoshi'],
  ETH: ['ethereum', 'ether', 'eth'],
  SOL: ['solana'],
  XRP: ['xrp', 'ripple'],
  BNB: ['bnb', 'binance coin'],
  DOGE: ['dogecoin', 'doge'],
  ADA: ['cardano'],
  AVAX: ['avalanche', 'avax'],
  LINK: ['chainlink'],
  DOT: ['polkadot'],
  SUI: ['sui network'],
  APT: ['aptos'],
  NEAR: ['near protocol'],
  ARB: ['arbitrum'],
  OP: ['optimism'],
  POL: ['polygon'],
  UNI: ['uniswap'],
  AAVE: ['aave'],
  LDO: ['lido'],
  CRV: ['curve finance'],
  JUP: ['jupiter exchange'],
  PENDLE: ['pendle'],
  TAO: ['bittensor'],
  RENDER: ['render network'],
  FET: ['fetch.ai', 'artificial superintelligence alliance'],
  SPY: ['s&p 500', 's&p500', 'wall street', 'stocks'],
  QQQ: ['nasdaq'],
  DIA: ['dow jones', 'the dow'],
  IWM: ['russell 2000', 'small caps', 'small-cap'],
  AAPL: ['apple', 'iphone'],
  MSFT: ['microsoft'],
  NVDA: ['nvidia'],
  GOOGL: ['alphabet', 'google'],
  AMZN: ['amazon'],
  META: ['meta platforms', 'facebook', 'instagram'],
  TSLA: ['tesla', 'elon musk'],
  AMD: ['amd'],
  AVGO: ['broadcom'],
  TSM: ['tsmc', 'taiwan semiconductor'],
  INTC: ['intel'],
  MU: ['micron'],
  COIN: ['coinbase'],
  MSTR: ['microstrategy', 'strategy inc', 'michael saylor', 'saylor'],
  HOOD: ['robinhood'],
  MARA: ['marathon digital', 'mara holdings'],
  RIOT: ['riot platforms'],
  IBIT: ['ishares bitcoin trust', 'ibit'],
  GLD: ['gold'],
  SLV: ['silver'],
  USO: ['crude oil', 'oil prices', 'opec', 'brent', 'wti'],
  UNG: ['natural gas'],
  TLT: ['treasury yields', 'bond yields', '10-year yield', 'treasuries'],
  UUP: ['dollar index', 'u.s. dollar', 'greenback'],
};

/**
 * Upper-case tickers matched only when written in capitals as a whole word (so "link", "dot" or
 * "op" in ordinary text don't count). Tickers that are also common words are left out.
 */
export const TICKER_STOPLIST = new Set([
  'A',
  'ALL',
  'ARE',
  'CEO',
  'CPI',
  'ETF',
  'FOR',
  'GDP',
  'IPO',
  'IT',
  'NEW',
  'NOW',
  'ONE',
  'OP',
  'SEC',
  'THE',
  'US',
  'USA',
  'AI',
]);

/** Words that make an untagged story sector-wide (crypto or equities). */
export const CRYPTO_SECTOR_TERMS =
  /\b(crypto|cryptocurrenc(y|ies)|stablecoins?|defi|altcoins?|blockchain|web3|tokens?|exchanges?|memecoins?|nfts?)\b/i;
export const EQUITY_SECTOR_TERMS =
  /\b(stocks?|equities|shares|earnings|wall street|s&p|nasdaq|dow|ipo)\b/i;
/** Macro words that make a story market-wide. */
export const MARKET_SCOPE_TERMS =
  /\b(fed|fomc|federal reserve|powell|interest rates?|rate (cut|hike)s?|inflation|cpi|ppi|pce|jobs report|payrolls|unemployment|gdp|recession|tariffs?|treasury|yields?|central bank|ecb|boj|sanctions?|government shutdown)\b/i;

// ---------------------------------------------------------------------------------------------
// Impact rules (rule-based scorer)
// ---------------------------------------------------------------------------------------------
export interface ImpactRule {
  pattern: RegExp;
  points: number; // Signed: + bullish, − bearish (of the story's subject)
  category: string;
  halfLifeMs?: number;
}

export const IMPACT_RULES: readonly ImpactRule[] = [
  // Regulation / legal
  { pattern: /\b(etf|fund)s? (approv|launch|go live|debut)/i, points: 45, category: 'regulation' },
  { pattern: /\bapprov(es|ed|al)\b/i, points: 25, category: 'regulation' },
  {
    pattern: /\b(rejects?|rejected|denies|denied|delays?|delayed)\b/i,
    points: -25,
    category: 'regulation',
  },
  {
    pattern: /\b(sues|sued|lawsuit|charges?|charged|indict(ed|ment)|probe|investigat(es|ion))\b/i,
    points: -30,
    category: 'legal',
  },
  {
    pattern: /\b(settles?|settlement|dismiss(es|ed)|drops? (case|charges|lawsuit))\b/i,
    points: 25,
    category: 'legal',
  },
  { pattern: /\b(bans?|banned|crackdown|outlaw)/i, points: -40, category: 'regulation' },
  {
    pattern: /\b(sanction(s|ed)?|blacklist(ed)?|designat(es|ed))\b/i,
    points: -20,
    category: 'regulation',
  },
  {
    pattern: /\b(legaliz|framework|clarity act|market structure bill|stablecoin bill)/i,
    points: 20,
    category: 'regulation',
    halfLifeMs: 48 * HOUR,
  },
  // Security
  {
    pattern: /\b(hack(s|ed)?|exploit(ed)?|breach|drain(ed)?|stolen|heist|attack(ed)?)\b/i,
    points: -50,
    category: 'security',
    halfLifeMs: 24 * HOUR,
  },
  // Corporate / adoption
  {
    pattern: /\b(bankrupt(cy)?|insolven(t|cy)|collapse[sd]?|chapter 11|default(s|ed)?)\b/i,
    points: -60,
    category: 'corporate',
    halfLifeMs: 48 * HOUR,
  },
  {
    pattern: /\b(partner(s|ship)|integrat(es|ion)|adopt(s|ion)|launch(es|ed)?)\b/i,
    points: 10,
    category: 'adoption',
  },
  {
    pattern: /\b(acquir(es|ed)|acquisition|buys?|bought|purchases?|treasury (buy|purchase))\b/i,
    points: 15,
    category: 'corporate',
  },
  { pattern: /\b(sells?|sold|dump(s|ed)?|offload(s|ed)?)\b/i, points: -15, category: 'flows' },
  { pattern: /\b(layoffs?|job cuts|cuts jobs)\b/i, points: -15, category: 'corporate' },
  {
    pattern: /\b(beats?|beat estimates|tops? estimates|record (revenue|profit|earnings))\b/i,
    points: 30,
    category: 'earnings',
    halfLifeMs: 24 * HOUR,
  },
  {
    pattern:
      /\b(miss(es|ed)? (estimates|expectations)|guidance cut|cuts? (guidance|outlook)|warns?)\b/i,
    points: -30,
    category: 'earnings',
    halfLifeMs: 24 * HOUR,
  },
  { pattern: /\b(raises? (guidance|outlook)|upgrade[sd]?)\b/i, points: 20, category: 'earnings' },
  { pattern: /\bdowngrade[sd]?\b/i, points: -20, category: 'earnings' },
  // Flows
  { pattern: /\binflows?\b/i, points: 15, category: 'flows' },
  { pattern: /\boutflows?\b/i, points: -15, category: 'flows' },
  { pattern: /\b(liquidat(ion|ions|ed))\b/i, points: -15, category: 'flows', halfLifeMs: 4 * HOUR },
  { pattern: /\b(short squeeze)\b/i, points: 15, category: 'flows', halfLifeMs: 4 * HOUR },
  // Macro
  {
    pattern: /\brate cuts?\b|\bcuts? (interest )?rates\b|\bdovish\b|\beasing\b/i,
    points: 30,
    category: 'macro',
    halfLifeMs: 48 * HOUR,
  },
  {
    pattern: /\brate hikes?\b|\braises? (interest )?rates\b|\bhawkish\b|\btightening\b/i,
    points: -30,
    category: 'macro',
    halfLifeMs: 48 * HOUR,
  },
  {
    pattern: /\b(hotter|higher) than expected\b|\binflation (rises|jumps|accelerates|heats)/i,
    points: -25,
    category: 'macro',
    halfLifeMs: 24 * HOUR,
  },
  {
    pattern: /\b(cooler|lower|softer) than expected\b|\binflation (eases|cools|slows)/i,
    points: 25,
    category: 'macro',
    halfLifeMs: 24 * HOUR,
  },
  { pattern: /\btariffs?\b|\btrade war\b/i, points: -25, category: 'macro', halfLifeMs: 24 * HOUR },
  {
    pattern: /\b(recession|slowdown|contraction)\b/i,
    points: -20,
    category: 'macro',
    halfLifeMs: 48 * HOUR,
  },
  {
    pattern: /\b(stimulus|rate relief|soft landing)\b/i,
    points: 20,
    category: 'macro',
    halfLifeMs: 48 * HOUR,
  },
  // Price action (short-lived)
  {
    pattern: /\b(soars?|surges?|rall(y|ies|ied)|jumps?|spikes?|rockets?|climbs?|gains?)\b/i,
    points: 12,
    category: 'price',
    halfLifeMs: 3 * HOUR,
  },
  {
    pattern: /\b(plunges?|crash(es|ed)?|tumbles?|slumps?|sinks?|drops?|falls?|slides?|tanks?)\b/i,
    points: -12,
    category: 'price',
    halfLifeMs: 3 * HOUR,
  },
  {
    pattern: /\b(record high|all-time high|ath|new high)\b/i,
    points: 18,
    category: 'price',
    halfLifeMs: 6 * HOUR,
  },
  {
    pattern: /\b(lowest since|multi-(month|year) low|new low)\b/i,
    points: -18,
    category: 'price',
    halfLifeMs: 6 * HOUR,
  },
];

export const RULE_SCORING = {
  /** Share of the other matches added to the strongest one. */
  secondaryShare: 0.35,
  matchedConfidence: 0.6,
  unmatchedConfidence: 0.2,
  /** Default half-life by scope (when the matched rule gives none). */
  halfLifeMs: { asset: 12 * HOUR, sector: 18 * HOUR, market: 24 * HOUR } satisfies Record<
    NewsScope,
    number
  >,
} as const;

// ---------------------------------------------------------------------------------------------
// Clustering
// ---------------------------------------------------------------------------------------------
export const CLUSTER = {
  windowMs: 18 * HOUR,
  jaccard: 0.5,
  /** Lower bar when the two stories share a tagged symbol. */
  jaccardWithEntity: 0.3,
  /** Impact/confidence multiplier per extra distinct source, capped. */
  confirmationBoost: 0.12,
  confirmationCap: 1.5,
  minTokens: 3,
} as const;

export const STOP_WORDS = new Set(
  (
    'a an and are as at be by for from has have in into is it its of on or that the this to was ' +
    'were will with after amid over says say said new just why how what who could would may ' +
    'than more most up down out about as vs via report reports week day today his her their ' +
    'you your we our us they them can not no yes all now here there'
  ).split(' '),
);

// ---------------------------------------------------------------------------------------------
// News component (scores)
// ---------------------------------------------------------------------------------------------
export const NEWS_COMPONENT = {
  /** Weight of a story by how it relates to the asset. */
  sectorWeight: 0.4,
  marketWeight: 0.3,
  /** raw → tanh(raw / saturation). ~one strong, confident, fresh story ≈ ±0.6. */
  saturation: 0.5,
  /** Stories older than this many half-lives are skipped. */
  maxHalfLives: 6,
  /**
   * Stories found only by the Surge Mode search count at this weight: a targeted search returns a
   * burst of paraphrases of the same themes that clustering doesn't always merge, and would
   * otherwise swing every score during a surge.
   */
  searchOnlyWeight: 0.35,
  /** Price-action recaps describe moves rather than cause them (and would feed back on them). */
  categoryWeights: { price: 0.3 } as Readonly<Record<string, number>>,
} as const;

// ---------------------------------------------------------------------------------------------
// LLM scorer (optional; on when ANTHROPIC_API_KEY is set)
// ---------------------------------------------------------------------------------------------
export const LLM = {
  dailyCapUsd: 5,
  /** Fast first pass, and the stronger model for high-impact or ambiguous stories. */
  models: { fast: 'claude-haiku-5-5', strong: 'claude-sonnet-5-5' },
  /** USD per million tokens (input, output). */
  pricing: {
    'claude-haiku-5-5': { input: 0.1, output: 0.5 },
    'claude-sonnet-5-5': { input: 2, output: 10 },
  } as Record<string, { input: number; output: number }>,
  effort: { fast: 'low', strong: 'medium' },
  maxTokens: { fast: 4000, strong: 4000, attribution: 2000 },
  batchSize: 10,
  /** Cost reserved before a call (checked against the cap): rough upper bound per call. */
  estimateUsd: { fast: 0.003, strong: 0.06 },
  escalateImpact: 50,
  escalateBelowConfidence: 0.4,
  /** How often new clusters are sent for scoring. */
  intervalMs: 60_000,
  /** Only clusters this recent are sent (older ones keep their rule score). */
  maxAgeMs: 12 * HOUR,
  redisSpendKey: (day: string) => `tcc:news:llm:${day}`,
  spendTtlSec: 3 * 24 * 3600,
  /** Weight of the LLM's view vs the rules once both exist. */
  llmWeight: 0.75,
  summaryMaxLength: 200,
} as const;

// ---------------------------------------------------------------------------------------------
// Economic calendar (Forex Factory weekly JSON; read by the web)
// ---------------------------------------------------------------------------------------------
export const CALENDAR = {
  url: 'https://nfs.faireconomy.media/ff_calendar_thisweek.json',
  cacheMs: 30 * MINUTE,
  /** Currencies shown by default (the rest stay behind the filter). */
  defaultCurrencies: ['USD', 'EUR', 'CNY', 'JPY', 'GBP'],
  impacts: ['High', 'Medium', 'Low', 'Holiday'] as const,
  /** Minutes before an event when its countdown turns urgent. */
  soonMinutes: 60,
} as const;
export type CalendarImpact = (typeof CALENDAR.impacts)[number];
