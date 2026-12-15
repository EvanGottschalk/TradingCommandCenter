import { describe, expect, it } from 'vitest';
import type { AssetClass } from '@tcc/config/assets';
import { NEWS_COMPONENT, NEWS_SEARCH } from '@tcc/config/news';
import { SURGE } from '@tcc/config/reactive';
import type { Candle } from '../types';
import { ruleEventCard } from './attribution';
import { NewsClusterer } from './cluster';
import { newsInputFor, newsSeries, storyScoreFactor, storyWeight } from './component';
import { confirmationBoost, ruleImpact } from './impact';
import { parseFeed, plainText } from './rss';
import { surgeReading, withSimulatedMove } from './surge';
import {
  classifyScope,
  cleanTitle,
  createEntityTagger,
  jaccard,
  newsItemId,
  normalizeUrl,
  tokenize,
} from './text';
import type { NewsItem } from './types';

const HOUR = 3_600_000;
const classOf = (s: string): AssetClass =>
  ['BTC', 'ETH', 'SOL'].includes(s) ? 'crypto' : 'equity';

function item(over: Partial<NewsItem> & { title: string }): NewsItem {
  return {
    id: newsItemId(`https://example.com/${encodeURIComponent(over.title)}/${over.sourceId ?? 's'}`),
    sourceId: 's',
    sourceName: 'Source',
    credibility: 0.8,
    url: 'https://example.com/a',
    summary: null,
    publishedAt: 0,
    fetchedAt: 0,
    tags: [],
    scope: 'asset',
    sectors: ['crypto'],
    impact: 0,
    confidence: 0.5,
    halfLifeMs: 12 * HOUR,
    category: null,
    ...over,
  };
}

describe('feed parsing', () => {
  it('reads RSS items with CDATA and entities', () => {
    const xml = `<rss><channel><title>Feed</title>
      <item><title><![CDATA[Bitcoin &amp; Ether rally]]></title><link>https://a.com/x?utm_source=rss</link>
      <pubDate>Mon, 14 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;Up &amp;amp; away&lt;/p&gt;</description></item>
      <item><title>No link</title></item>
    </channel></rss>`;
    const entries = parseFeed(xml);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.title).toBe('Bitcoin & Ether rally');
    expect(entries[0]!.publishedAt).toBe(Date.UTC(2026, 11, 14, 10));
    expect(entries[0]!.summary).toBe('Up & away');
  });
  it('reads Atom entries', () => {
    const xml = `<feed><entry><title>Fed statement</title><link rel="alternate" href="https://fed.gov/a"/>
      <updated>2026-12-14T19:00:00Z</updated></entry></feed>`;
    const [e] = parseFeed(xml);
    expect(e!.url).toBe('https://fed.gov/a');
    expect(e!.publishedAt).toBe(Date.UTC(2026, 11, 14, 19));
  });
  it('strips tags and decodes numeric entities', () => {
    expect(plainText('<b>A</b> &#8217; &#x2014; B')).toBe('A ’ — B');
  });
});

describe('text helpers', () => {
  it('normalizes URLs so tracking variants share an id', () => {
    expect(normalizeUrl('https://A.com/x/?utm_source=rss#top')).toBe('https://a.com/x');
    expect(newsItemId('https://a.com/x?utm_medium=y')).toBe(newsItemId('https://a.com/x/'));
  });
  it('drops a Google News source suffix', () => {
    expect(cleanTitle('Bitcoin slides below $90,000 as ETF outflows grow - Reuters', 300)).toBe(
      'Bitcoin slides below $90,000 as ETF outflows grow',
    );
  });
  it('tokenizes without stop-words and compares titles', () => {
    const a = tokenize('SEC approves spot Solana ETFs');
    const b = tokenize('The SEC approved spot Solana ETF filings');
    expect(a.has('the')).toBe(false);
    expect(jaccard(a, b)).toBeGreaterThan(0.3);
  });
  it('tags aliases and capitalized tickers, not common words', () => {
    const tagger = createEntityTagger(['BTC', 'LINK', 'NVDA', 'OP']);
    expect(tagger.tag('Bitcoin and NVDA rise; link your wallet')).toEqual(['BTC', 'NVDA']);
    expect(tagger.tag('Chainlink jumps')).toEqual(['LINK']);
    expect(tagger.tag('OP mainnet upgrade')).toEqual([]);
  });
  it('classifies scope', () => {
    const src = { sectors: ['crypto'] as AssetClass[], kind: 'crypto' as const };
    expect(classifyScope('Fed holds rates steady', [], src, classOf).scope).toBe('market');
    expect(classifyScope('Bitcoin ETF inflows', ['BTC'], src, classOf).scope).toBe('asset');
    expect(classifyScope('Crypto exchanges face new rules', [], src, classOf)).toEqual({
      scope: 'sector',
      sectors: ['crypto'],
    });
    expect(classifyScope('Acme widgets recalled', [], src, classOf).scope).toBe('asset');
  });
});

describe('rule impact', () => {
  it('scores bearish and bullish headlines', () => {
    const hack = ruleImpact('Exchange hacked, $200M drained', 1, 'asset');
    expect(hack.impact).toBeLessThan(-40);
    expect(hack.category).toBe('security');
    expect(ruleImpact('SEC approves spot ETF launch', 1, 'asset').impact).toBeGreaterThan(40);
  });
  it('gives low confidence when nothing matches', () => {
    const r = ruleImpact('A quiet weekend', 0.8, 'sector');
    expect(r.impact).toBe(0);
    expect(r.confidence).toBeLessThan(0.2);
  });
  it('caps the confirmation boost', () => {
    expect(confirmationBoost(1)).toBe(1);
    expect(confirmationBoost(50)).toBe(1.5);
  });
});

describe('clustering', () => {
  it('groups the same story from several sources and boosts it', () => {
    const c = new NewsClusterer();
    const a = item({
      title: 'SEC approves spot Solana ETFs',
      sourceId: 'a',
      tags: ['SOL'],
      impact: 40,
      confidence: 0.6,
    });
    const b = item({
      title: 'SEC approved spot Solana ETF filings',
      sourceId: 'b',
      tags: ['SOL'],
      impact: 40,
      confidence: 0.6,
      publishedAt: HOUR,
    });
    const other = item({
      title: 'Nvidia earnings beat estimates on AI demand',
      sourceId: 'a',
      tags: ['NVDA'],
      publishedAt: HOUR,
    });
    expect(c.add(a)!.isNew).toBe(true);
    const joined = c.add(b)!;
    expect(joined.isNew).toBe(false);
    expect(joined.cluster.sources).toBe(2);
    expect(joined.cluster.impact).toBe(Math.round(40 * confirmationBoost(2)));
    expect(c.add(other)!.isNew).toBe(true);
    expect(c.add(a)).toBeNull(); // Same id again
    expect(c.clusters()).toHaveLength(2);
  });
  it('lets an LLM view override scope and blend impact', () => {
    const c = new NewsClusterer();
    const { cluster } = c.add(
      item({ title: 'Tariff talks resume', impact: -25, confidence: 0.6 }),
    )!;
    c.setLlm(cluster.id, {
      impact: -60,
      confidence: 0.9,
      scope: 'market',
      assets: ['SPY'],
      halfLifeMs: HOUR,
      summary: '',
      model: 'm',
      at: 0,
    });
    expect(cluster.scope).toBe('market');
    expect(cluster.tags).toContain('SPY');
    expect(cluster.impact).toBeLessThan(-25);
  });
  it('prunes old clusters', () => {
    const c = new NewsClusterer();
    c.add(item({ title: 'Old story about markets today', publishedAt: 0 }));
    c.prune(HOUR);
    expect(c.clusters()).toHaveLength(0);
  });
});

describe('news component', () => {
  const story = {
    tags: ['BTC'],
    scope: 'asset' as const,
    sectors: ['crypto'] as AssetClass[],
    impact: 50,
    confidence: 0.8,
    halfLifeMs: HOUR,
    firstSeen: 10 * HOUR,
  };
  it('weights stories by relation to the asset', () => {
    expect(storyWeight(story, 'BTC', 'crypto')).toBe(1);
    expect(storyWeight(story, 'ETH', 'crypto')).toBe(0);
    expect(storyWeight({ ...story, tags: [], scope: 'sector' }, 'ETH', 'crypto')).toBe(
      NEWS_COMPONENT.sectorWeight,
    );
    expect(storyWeight({ ...story, tags: [], scope: 'sector' }, 'SPY', 'etf')).toBe(0);
    expect(storyWeight({ ...story, tags: [], scope: 'market' }, 'SPY', 'etf')).toBe(
      NEWS_COMPONENT.marketWeight,
    );
  });
  it('discounts search-only bursts and price-action recaps', () => {
    expect(
      storyScoreFactor({ ...story, category: 'security', items: [{ sourceId: 'theblock' }] }),
    ).toBe(1);
    expect(storyScoreFactor({ ...story, items: [{ sourceId: NEWS_SEARCH.id }] })).toBe(
      NEWS_COMPONENT.searchOnlyWeight,
    );
    expect(storyScoreFactor({ ...story, category: 'price' })).toBe(
      NEWS_COMPONENT.categoryWeights.price,
    );
    const full = newsInputFor('BTC', 'crypto', [story], 0).events[0]!.value;
    const damped = newsInputFor('BTC', 'crypto', [{ ...story, category: 'price' }], 0).events[0]!
      .value;
    expect(damped).toBeCloseTo(full * NEWS_COMPONENT.categoryWeights.price!);
  });
  it('is causal, decays, and is NaN before coverage', () => {
    const input = newsInputFor('BTC', 'crypto', [story], 5 * HOUR);
    const s = newsSeries([4 * HOUR, 9 * HOUR, 10 * HOUR, 11 * HOUR], input);
    expect(s[0]).toBeNaN();
    expect(s[1]).toBe(0); // Before the story
    expect(s[2]).toBeCloseTo(Math.tanh((0.5 * 0.8) / NEWS_COMPONENT.saturation));
    expect(s[3]!).toBeCloseTo(Math.tanh((0.5 * 0.8 * 0.5) / NEWS_COMPONENT.saturation));
  });
});

function quietCandles(n: number, start = 100): Candle[] {
  const out: Candle[] = [];
  let p = start;
  for (let i = 0; i < n; i++) {
    const next = p * (1 + (i % 2 ? 0.0004 : -0.0004));
    out.push({
      ts: i * 60_000,
      open: p,
      high: Math.max(p, next),
      low: Math.min(p, next),
      close: next,
      volume: 10,
    });
    p = next;
  }
  return out;
}

describe('surge detection', () => {
  it('stays quiet on a calm series', () => {
    const r = surgeReading(quietCandles(SURGE.candles))!;
    expect(r.triggered).toBe(false);
    expect(Math.abs(r.z)).toBeLessThan(1);
  });
  it('triggers on a simulated sharp drop with a volume spike', () => {
    const r = surgeReading(withSimulatedMove(quietCandles(SURGE.candles), -0.03, 8))!;
    expect(r.triggered).toBe(true);
    expect(r.direction).toBe(-1);
    expect(r.z).toBeLessThan(-SURGE.zTrigger);
    expect(r.returnPct).toBeCloseTo(-3, 1);
    expect(r.volumeRatio).toBeGreaterThan(SURGE.volumeTrigger);
  });
  it('needs enough history', () => {
    expect(surgeReading(quietCandles(20))).toBeNull();
  });
});

describe('attribution', () => {
  const start = 100 * HOUR;
  const surge = {
    symbol: 'BTC',
    assetClass: 'crypto' as AssetClass,
    startedAt: start,
    direction: -1 as const,
  };
  it('picks the recent, same-direction story about the asset', () => {
    const c = new NewsClusterer();
    c.add(
      item({
        title: 'Major exchange hacked as bitcoin drained from hot wallets',
        tags: ['BTC'],
        impact: -50,
        confidence: 0.7,
        publishedAt: start - 10 * 60_000,
        sourceId: 'a',
      }),
    );
    c.add(
      item({
        title: 'Ethereum upgrade date set by developers',
        tags: ['ETH'],
        impact: 10,
        confidence: 0.6,
        publishedAt: start - 5 * 60_000,
        sourceId: 'b',
      }),
    );
    c.add(
      item({
        title: 'Analyst sees bitcoin rally into next year',
        tags: ['BTC'],
        impact: 12,
        confidence: 0.4,
        publishedAt: start - 20 * 60_000,
        sourceId: 'c',
      }),
    );
    const card = ruleEventCard(c.clusters(), surge, start + 60_000);
    expect(card.status).toBe('attributed');
    expect(card.candidates[0]!.title).toMatch(/hacked/);
    expect(card.candidates.every((x) => !x.title.startsWith('Ethereum'))).toBe(true);
  });
  it('says unexplained when nothing fits', () => {
    const card = ruleEventCard([], surge, start);
    expect(card.status).toBe('unexplained');
    expect(card.causeId).toBeNull();
  });
});
