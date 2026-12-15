import { describe, expect, it } from 'vitest';
import { DEFAULT_GROUPS } from '@tcc/config/assets';
import { mergeGroups } from './groups';

const first = DEFAULT_GROUPS[0]!;

describe('mergeGroups', () => {
  it('returns the built-ins unchanged when the user has no rows', () => {
    const out = mergeGroups([]);
    expect(out.map((g) => g.id)).toEqual(DEFAULT_GROUPS.map((g) => g.id));
    expect(out[0]).toMatchObject({
      name: first.name,
      symbols: [...first.members],
      builtIn: true,
      edited: false,
      hidden: false,
    });
  });

  it('applies an edited built-in in place and appends custom groups', () => {
    const out = mergeGroups([
      { slug: 'custom-abc', name: 'Mine', symbols: ['BTC'], builtIn: false, hidden: false },
      { slug: first.id, name: 'Renamed', symbols: ['ETH'], builtIn: true, hidden: true },
    ]);
    expect(out[0]).toMatchObject({
      id: first.id,
      name: 'Renamed',
      symbols: ['ETH'],
      builtIn: true,
      edited: true,
      hidden: true,
    });
    expect(out).toHaveLength(DEFAULT_GROUPS.length + 1);
    expect(out[out.length - 1]).toMatchObject({ id: 'custom-abc', builtIn: false, edited: false });
  });
});
