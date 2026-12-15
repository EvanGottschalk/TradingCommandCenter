// Text helpers for news: ids, tokens for clustering, and entity / scope tagging.

import type { AssetClass } from '@tcc/config/assets';
import {
  CLUSTER,
  CRYPTO_SECTOR_TERMS,
  ENTITY_ALIASES,
  EQUITY_SECTOR_TERMS,
  MARKET_SCOPE_TERMS,
  STOP_WORDS,
  TICKER_STOPLIST,
  type NewsScope,
  type NewsSource,
} from '@tcc/config/news';

/** 64-bit FNV-1a of a string, as 16 hex characters (two 32-bit passes with different seeds). */
export function hashId(text: string): string {
  const pass = (seed: number) => {
    let h = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
  };
  return pass(0x811c9dc5) + pass(0x050c5d1f);
}

const TRACKING_PARAMS = /^(utm_|fbclid$|gclid$|mc_|ref$|cmpid$|taid$|__twitter)/i;

/** URL without tracking parameters, fragment or trailing slash; host lower-cased. */
export function normalizeUrl(url: string): string {
  // Plain string handling (core has no DOM/Node types): scheme://host lower-cased, fragment and
  // tracking parameters removed, trailing slash dropped.
  const noHash = url.trim().split('#')[0]!;
  const [base, query] = noHash.split(/\?(.*)/s, 2) as [string, string | undefined];
  const origin = /^([a-z][a-z0-9+.-]*:\/\/[^/]+)/i.exec(base);
  let path = origin ? origin[1]!.toLowerCase() + base.slice(origin[1]!.length) : base;
  if (path.endsWith('/')) path = path.slice(0, -1);
  const kept = (query ?? '').split('&').filter((p) => p && !TRACKING_PARAMS.test(p.split('=')[0]!));
  return kept.length ? `${path}?${kept.join('&')}` : path;
}

export const newsItemId = (url: string) => hashId(normalizeUrl(url));

/** Google News appends " - Source" to titles; drop it for clustering and display. */
export function cleanTitle(title: string, maxLength: number): string {
  const t = title.replace(/\s+-\s+[^-]{2,60}$/, (m) => (title.length - m.length > 20 ? '' : m));
  return t.length > maxLength ? `${t.slice(0, maxLength - 1)}…` : t;
}

/** Content words of a title: lower-case, stop-words removed, plural "s" dropped. */
export function tokenize(title: string): Set<string> {
  const out = new Set<string>();
  for (const raw of title.toLowerCase().split(/[^a-z0-9$%.]+/)) {
    const w = raw.replace(/^\.+|\.+$/g, '');
    if (w.length < 2 || STOP_WORDS.has(w)) continue;
    out.add(w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
  }
  return out;
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size < CLUSTER.minTokens || b.size < CLUSTER.minTokens) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface EntityTagger {
  tag(text: string): string[];
}

/**
 * Tags symbols a text names: aliases (case-insensitive whole words) and known tickers written in
 * capitals ("BTC", "NVDA"). `symbols` are the tickers to recognize (registry + group members).
 */
export function createEntityTagger(symbols: Iterable<string>): EntityTagger {
  const aliasRes: { symbol: string; re: RegExp }[] = [];
  for (const [symbol, aliases] of Object.entries(ENTITY_ALIASES)) {
    const alt = aliases.map(escapeRe).join('|');
    aliasRes.push({ symbol, re: new RegExp(`(^|[^a-z0-9])(${alt})(?=$|[^a-z0-9])`, 'i') });
  }
  const tickers = new Set<string>();
  for (const s of symbols) {
    const t = s.toUpperCase();
    if (t.length >= 2 && !TICKER_STOPLIST.has(t)) tickers.add(t);
  }
  return {
    tag(text: string): string[] {
      const found = new Set<string>();
      for (const { symbol, re } of aliasRes) if (re.test(text)) found.add(symbol);
      for (const m of text.matchAll(
        /(?:^|[^A-Za-z0-9$])\$?([A-Z][A-Z0-9]{1,5})(?=$|[^A-Za-z0-9])/g,
      )) {
        const t = m[1]!;
        if (tickers.has(t)) found.add(t);
      }
      return [...found].sort();
    },
  };
}

const EQUITY_SECTORS: AssetClass[] = ['equity', 'etf', 'index'];

/** Scope and sectors of a story from its text, tags and source. */
export function classifyScope(
  text: string,
  tags: readonly string[],
  source: Pick<NewsSource, 'defaultScope' | 'sectors' | 'kind'>,
  classOf: (symbol: string) => AssetClass,
): { scope: NewsScope; sectors: AssetClass[] } {
  const crypto = CRYPTO_SECTOR_TERMS.test(text);
  const equity = EQUITY_SECTOR_TERMS.test(text);
  const sectorsFromText: AssetClass[] = [
    ...(crypto ? (['crypto'] as AssetClass[]) : []),
    ...(equity ? EQUITY_SECTORS : []),
  ];
  const tagSectors = new Set<AssetClass>();
  for (const t of tags) {
    const c = classOf(t);
    if (c === 'crypto') tagSectors.add('crypto');
    else EQUITY_SECTORS.forEach((s) => tagSectors.add(s));
  }
  if (source.defaultScope === 'market' || MARKET_SCOPE_TERMS.test(text)) {
    return { scope: 'market', sectors: [...source.sectors] };
  }
  if (tags.length) return { scope: 'asset', sectors: [...tagSectors] };
  if (sectorsFromText.length) return { scope: 'sector', sectors: sectorsFromText };
  // About something outside the registry (an untracked company, say): shown in the feed under the
  // source's sectors, but it moves no score (asset scope with no tagged asset).
  return { scope: 'asset', sectors: [...source.sectors] };
}
