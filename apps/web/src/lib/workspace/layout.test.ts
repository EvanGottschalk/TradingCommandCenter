import { describe, expect, it } from 'vitest';
import type { SerializedDockview } from 'dockview-react';
import { layoutSignature, panelsFromLayout } from './layout';
import { acceptsSubject, makePanelParams, parseTypedSubject, sameSubject } from './subject';

const params = (symbol: string) =>
  makePanelParams('priceChart', { subject: { kind: 'asset', symbol } });

function layout(sizes: number[], symbol = 'BTC'): SerializedDockview {
  return {
    grid: {
      orientation: 'HORIZONTAL',
      width: 1000,
      height: 600,
      root: {
        type: 'branch',
        size: 600,
        data: [
          { type: 'leaf', size: sizes[0]!, data: { id: 'g1', views: ['a'], activeView: 'a' } },
          { type: 'leaf', size: sizes[1]!, data: { id: 'g2', views: ['b', 'c'], activeView: 'b' } },
        ],
      },
    },
    panels: {
      a: { id: 'a', contentComponent: 'panel', params: params(symbol) },
      b: { id: 'b', contentComponent: 'panel', params: makePanelParams('newsFeed') },
      c: { id: 'c', contentComponent: 'panel', params: makePanelParams('scorecard') },
    },
  } as unknown as SerializedDockview;
}

describe('layoutSignature', () => {
  it('ignores sizes', () => {
    expect(layoutSignature(layout([400, 600]))).toBe(layoutSignature(layout([700, 300])));
  });
  it('changes when panel params change', () => {
    expect(layoutSignature(layout([500, 500], 'BTC'))).not.toBe(
      layoutSignature(layout([500, 500], 'ETH')),
    );
  });
  it('is empty for no layout', () => {
    expect(layoutSignature(null)).toBe('');
  });
});

describe('panelsFromLayout', () => {
  it('lists panels in grid order', () => {
    expect(panelsFromLayout(layout([1, 1])).map((p) => p.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('subjects', () => {
  it('falls back to a valid default subject', () => {
    expect(makePanelParams('priceChart', { subject: { kind: 'market' } }).subject).toEqual({
      kind: 'asset',
      symbol: 'BTC',
    });
  });
  it('knows which subjects a panel accepts', () => {
    expect(acceptsSubject('priceChart', { kind: 'group', id: 'defi' })).toBe(false);
    expect(acceptsSubject('scorecard', { kind: 'group', id: 'defi' })).toBe(true);
  });
  it('parses typed text', () => {
    expect(parseTypedSubject('sol')).toEqual({ kind: 'asset', symbol: 'SOL' });
    expect(parseTypedSubject('crypto majors')).toEqual({ kind: 'group', id: 'crypto-majors' });
    expect(parseTypedSubject('  ')).toBeNull();
    expect(parseTypedSubject('not a symbol!')).toBeNull();
  });
  it('compares subjects', () => {
    expect(sameSubject({ kind: 'asset', symbol: 'BTC' }, { kind: 'asset', symbol: 'BTC' })).toBe(
      true,
    );
    expect(sameSubject({ kind: 'market' }, { kind: 'asset', symbol: 'BTC' })).toBe(false);
  });
});
