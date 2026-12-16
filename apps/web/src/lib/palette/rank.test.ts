import { describe, expect, it } from 'vitest';
import { MATCH_TIER, highlightParts, matchAny, matchText } from './rank';

const score = (q: string, t: string) => matchText(q, t)?.score ?? -1;

describe('palette ranking', () => {
  it('orders the tiers exact > prefix > word start > substring > subsequence', () => {
    const exact = score('risk', 'Risk');
    const prefix = score('risk', 'Risk & Position Sizer');
    const word = score('pos', 'Risk & Position Sizer');
    const sub = score('osit', 'Risk & Position Sizer');
    const subseq = score('rps', 'Risk & Position Sizer');
    expect(exact).toBe(MATCH_TIER.exact);
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(sub);
    expect(sub).toBeGreaterThan(subseq);
    expect(subseq).toBeGreaterThanOrEqual(MATCH_TIER.subsequence);
  });

  it('rejects text missing a query character', () => {
    expect(matchText('xyz', 'Price Chart')).toBeNull();
  });

  it('is case-insensitive and treats an empty query as a neutral match', () => {
    expect(score('BTC', 'btc')).toBe(MATCH_TIER.exact);
    expect(matchText('  ', 'anything')).toEqual({ score: 0, ranges: [] });
  });

  it('prefers a word-start hit later in the text over an earlier mid-word hit', () => {
    expect(matchText('art', 'Start Chart Art')!.ranges).toEqual([[12, 15]]);
  });

  it('prefers shorter texts within a tier', () => {
    expect(score('eth', 'ETHUSD')).toBeGreaterThan(score('eth', 'Ethereum Classic Token'));
  });

  it('an action named by the query beats a weaker match elsewhere', () => {
    // "stress" exactly names nothing, but is a word start in the action's label.
    const action = score('stress', 'Open perf stress workspace (16 panels)');
    expect(action).toBeGreaterThan(MATCH_TIER.substring);
  });

  it('reports subsequence ranges, merging adjacent characters', () => {
    expect(matchText('pc', 'Price Chart')!.ranges).toEqual([
      [0, 1],
      [6, 7],
    ]);
    expect(matchText('prch', 'Price Chart')!.ranges).toEqual([
      [0, 2],
      [6, 8],
    ]);
  });

  it('matchAny picks the best of several texts', () => {
    const m = matchAny('bitcoin', ['BTC', 'Bitcoin']);
    expect(m).toMatchObject({ index: 1, score: MATCH_TIER.exact });
    expect(matchAny('zzz', ['BTC', 'Bitcoin'])).toBeNull();
  });

  it('splits text into highlight parts', () => {
    expect(
      highlightParts('Price Chart', [
        [0, 2],
        [6, 8],
      ]),
    ).toEqual([
      { text: 'Pr', hit: true },
      { text: 'ice ', hit: false },
      { text: 'Ch', hit: true },
      { text: 'art', hit: false },
    ]);
    expect(highlightParts('abc', [])).toEqual([{ text: 'abc', hit: false }]);
  });
});
