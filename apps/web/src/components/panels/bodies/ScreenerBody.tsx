'use client';

// Watchlist / Screener: every scored asset in the panel's subject (the market, or one group) for
// its timeframe. Sort by any column, filter by text or direction, save screens (per panel).
// Clicking a row sends the asset to the panel's link color.
import { useMemo, useRef, useState } from 'react';
import type { AssetScore } from '@tcc/core';
import { SCORE_SCALE } from '@tcc/config/scoring';
import { SCORE_UI } from '@tcc/config/ui_config';
import { NUMBER_TEXT, SCORE_TEXT, SCREENER_TEXT } from '@tcc/config/ui_text';
import { useGroupStore } from '@/lib/groups/store';
import { formatPrice } from '@/lib/market/format';
import { findGroup, useScoresFeed, useSnapshot } from '@/lib/scores/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useSendSubject } from '@/lib/workspace/send';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { MenuHeading, MenuItem, Popover } from '../../ui/Popover';
import { fmtPct0, fmtScore, ScoresGate, scoreColor, UpdatedAgo } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const COLUMNS = [
  'symbol',
  'price',
  'change',
  'score',
  'ta',
  'fa',
  'relVolume',
  'expectedMove',
  'confidence',
] as const;
type ColumnId = (typeof COLUMNS)[number];
const COMPACT_HIDDEN: readonly ColumnId[] = ['ta', 'fa', 'relVolume', 'confidence'];
const DIRECTIONS = ['all', 'bullish', 'bearish'] as const;
type Direction = (typeof DIRECTIONS)[number];

interface Screen {
  name: string;
  sortBy: ColumnId;
  sortDir: 'asc' | 'desc';
  filter: string;
  direction: Direction;
}

const value = (a: AssetScore, col: ColumnId): number | string | null => {
  switch (col) {
    case 'symbol':
      return a.symbol;
    case 'price':
      return a.price;
    case 'change':
      return a.changePct;
    case 'score':
      return a.score;
    case 'ta':
      return a.taScore;
    case 'fa':
      return null; // News scores: Phase 6
    case 'relVolume':
      return a.relVolume;
    case 'expectedMove':
      return a.expectedMovePct;
    case 'confidence':
      return a.confidence;
  }
};

const signed = (v: number | null, digits = 2) =>
  v === null
    ? NUMBER_TEXT.noValue
    : `${v > 0 ? '+' : ''}${v.toFixed(digits)}${NUMBER_TEXT.percent}`;

export function ScreenerBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const screensRef = useRef<HTMLButtonElement>(null);
  const { width, visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const snap = useSnapshot(params.timeframe);
  const groups = useGroupStore((s) => s.groups);
  const api = useWorkspaceStore((s) => s.api);
  const send = useSendSubject(params);
  const [screensOpen, setScreensOpen] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);

  const s = params.settings;
  const sortBy = (COLUMNS as readonly string[]).includes(String(s.sortBy))
    ? (s.sortBy as ColumnId)
    : 'score';
  const sortDir: 'asc' | 'desc' = s.sortDir === 'asc' ? 'asc' : 'desc';
  const filter = typeof s.filter === 'string' ? s.filter : '';
  const direction: Direction = DIRECTIONS.includes(s.direction as Direction)
    ? (s.direction as Direction)
    : 'all';
  const screens = Array.isArray(s.screens) ? (s.screens as Screen[]) : [];
  const save = (patch: Record<string, unknown>) => api && setPanelSettings(api, panelId, patch);
  const compact = width > 0 && width < SCORE_UI.compactWidth * 1.6;
  const columns = COLUMNS.filter((c) => !compact || !COMPACT_HIDDEN.includes(c));

  const { rows, total } = useMemo(() => {
    if (!snap) return { rows: [] as AssetScore[], total: 0 };
    let list = snap.assets;
    if (params.subject.kind === 'group') {
      const id = params.subject.id;
      const members = new Set(
        findGroup(snap, id)?.members ?? groups.find((g) => g.id === id)?.symbols ?? [],
      );
      list = list.filter((a) => members.has(a.symbol));
    }
    const total = list.length;
    const q = filter.trim().toUpperCase();
    const out = list.filter((a) => {
      if (q && !a.symbol.includes(q) && !a.name.toUpperCase().includes(q)) return false;
      if (direction === 'bullish') return (a.score ?? SCORE_SCALE.neutral) > SCORE_SCALE.neutral;
      if (direction === 'bearish') return (a.score ?? SCORE_SCALE.neutral) < SCORE_SCALE.neutral;
      return true;
    });
    const dir = sortDir === 'asc' ? 1 : -1;
    out.sort((a, b) => {
      const va = value(a, sortBy);
      const vb = value(b, sortBy);
      if (va === null && vb === null) return 0;
      if (va === null) return 1; // Missing values last either way
      if (vb === null) return -1;
      return (typeof va === 'string' ? va.localeCompare(vb as string) : va - (vb as number)) * dir;
    });
    return { rows: out, total };
  }, [snap, params.subject, groups, filter, direction, sortBy, sortDir]);

  const clickHeader = (col: ColumnId) =>
    save(
      col === sortBy
        ? { sortDir: sortDir === 'asc' ? 'desc' : 'asc' }
        : { sortBy: col, sortDir: col === 'symbol' ? 'asc' : 'desc' },
    );

  const cell = (a: AssetScore, col: ColumnId) => {
    switch (col) {
      case 'symbol':
        return (
          <span title={a.name}>
            <span style={{ color: themeColor('text') }}>{a.symbol}</span>
          </span>
        );
      case 'price':
        return formatPrice(a.price);
      case 'change':
        return (
          <span
            style={{
              color: (a.changePct ?? 0) >= 0 ? themeColor('bullish') : themeColor('bearish'),
            }}
          >
            {signed(a.changePct)}
          </span>
        );
      case 'score':
      case 'ta': {
        const v = col === 'score' ? a.score : a.taScore;
        return (
          <span
            className="inline-block min-w-8 rounded-sm px-1 text-center tabular-nums"
            style={{ background: scoreColor(v), color: themeColor('text') }}
          >
            {fmtScore(v)}
          </span>
        );
      }
      case 'fa':
        return <span style={{ color: themeColor('textFaint') }}>{NUMBER_TEXT.noValue}</span>;
      case 'relVolume':
        return a.relVolume === null
          ? NUMBER_TEXT.noValue
          : `${a.relVolume.toFixed(2)}${NUMBER_TEXT.times}`;
      case 'expectedMove':
        return a.expectedMovePct === null
          ? NUMBER_TEXT.noValue
          : `±${a.expectedMovePct.toFixed(2)}${NUMBER_TEXT.percent}`;
      case 'confidence':
        return fmtPct0(a.confidence);
    }
  };

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <div
        className="flex flex-wrap items-center gap-2 border-b px-2 py-1.5"
        style={{ borderColor: themeColor('border') }}
      >
        <input
          value={filter}
          onChange={(e) => save({ filter: e.target.value })}
          placeholder={SCREENER_TEXT.filter}
          className="tcc-input w-32 rounded px-2 py-0.5"
        />
        <div
          className="flex overflow-hidden rounded border"
          style={{ borderColor: themeColor('border') }}
        >
          {DIRECTIONS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => save({ direction: d })}
              className="px-2 py-0.5"
              style={{
                background: d === direction ? themeColor('accentSoft') : 'transparent',
                color: d === direction ? themeColor('text') : themeColor('textMuted'),
              }}
            >
              {SCREENER_TEXT.direction[d]}
            </button>
          ))}
        </div>
        <button
          ref={screensRef}
          type="button"
          className="tcc-button rounded px-2 py-0.5"
          onClick={() => setScreensOpen((o) => !o)}
        >
          {SCREENER_TEXT.screens}
        </button>
        <Popover anchorRef={screensRef} open={screensOpen} onClose={() => setScreensOpen(false)}>
          <MenuHeading>{SCREENER_TEXT.screens}</MenuHeading>
          {screens.length === 0 && (
            <MenuItem disabled label={SCREENER_TEXT.noScreens} onSelect={() => {}} />
          )}
          {screens.map((sc, i) => (
            <div key={`${sc.name}-${i}`} className="flex items-center">
              <div className="min-w-0 flex-1">
                <MenuItem
                  label={sc.name}
                  onSelect={() => {
                    save({
                      sortBy: sc.sortBy,
                      sortDir: sc.sortDir,
                      filter: sc.filter,
                      direction: sc.direction,
                    });
                    setScreensOpen(false);
                  }}
                />
              </div>
              <button
                type="button"
                className="px-2 text-[11px]"
                style={{ color: themeColor('textFaint') }}
                onClick={() => save({ screens: screens.filter((_, k) => k !== i) })}
              >
                {SCREENER_TEXT.deleteScreen}
              </button>
            </div>
          ))}
          <MenuItem
            label={SCREENER_TEXT.saveScreen}
            onSelect={() => {
              setNaming('');
              setScreensOpen(false);
            }}
          />
        </Popover>
        {naming !== null && (
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              const name = naming.trim();
              if (name)
                save({ screens: [...screens, { name, sortBy, sortDir, filter, direction }] });
              setNaming(null);
            }}
          >
            <input
              autoFocus
              value={naming}
              onChange={(e) => setNaming(e.target.value)}
              placeholder={SCREENER_TEXT.screenName}
              className="tcc-input w-28 rounded px-2 py-0.5"
            />
            <button type="submit" className="tcc-button rounded px-2 py-0.5">
              {SCREENER_TEXT.save}
            </button>
            <button
              type="button"
              className="px-1"
              style={{ color: themeColor('textMuted') }}
              onClick={() => setNaming(null)}
            >
              {SCREENER_TEXT.cancel}
            </button>
          </form>
        )}
        <span className="flex-1" />
        {snap && (
          <span style={{ color: themeColor('textFaint') }}>
            {SCREENER_TEXT.count(rows.length, total)}
          </span>
        )}
      </div>
      <ScoresGate ready={!!snap}>
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse">
            <thead className="sticky top-0" style={{ background: themeColor('surface') }}>
              <tr>
                {columns.map((c) => (
                  <th
                    key={c}
                    className={`px-2 py-1 font-normal whitespace-nowrap ${c === 'symbol' ? 'text-left' : 'text-right'}`}
                  >
                    <button
                      type="button"
                      onClick={() => clickHeader(c)}
                      title={SCREENER_TEXT.columnTitles[c]}
                      className="text-[10px] tracking-[0.1em] uppercase"
                      style={{
                        color: c === sortBy ? themeColor('accent') : themeColor('textMuted'),
                      }}
                    >
                      {SCREENER_TEXT.columns[c]}
                      {c === sortBy && (sortDir === 'asc' ? ' ↑' : ' ↓')}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr
                  key={a.symbol}
                  onClick={() => send?.({ kind: 'asset', symbol: a.symbol })}
                  title={send ? SCORE_TEXT.sendHint : SCORE_TEXT.linkFirst}
                  className="cursor-pointer border-b hover:bg-[var(--tcc-color-surface-hover)]"
                  style={{ borderColor: themeColor('border'), height: SCORE_UI.tableRowHeight }}
                >
                  {columns.map((c) => (
                    <td
                      key={c}
                      className={`px-2 whitespace-nowrap tabular-nums ${c === 'symbol' ? 'text-left' : 'text-right'}`}
                      style={{ color: themeColor('textMuted') }}
                    >
                      {cell(a, c)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <div className="p-4 text-center" style={{ color: themeColor('textMuted') }}>
              {SCREENER_TEXT.empty}
            </div>
          )}
        </div>
        {snap && (
          <div
            className="border-t px-3 py-1 text-[11px]"
            style={{ borderColor: themeColor('border') }}
          >
            <UpdatedAgo at={snap.computedAt} />
          </div>
        )}
      </ScoresGate>
    </div>
  );
}
