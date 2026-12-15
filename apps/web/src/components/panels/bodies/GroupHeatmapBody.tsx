'use client';

// Group Heatmap: groups × timeframes, each cell colored by the group's score (number shown too).
// Clicking a group or cell sends the group to the panel's link color. Column headers sort.
import { useMemo, useRef } from 'react';
import type { GroupScore } from '@tcc/core';
import { TIMEFRAMES, type TimeframeId } from '@tcc/config/timeframes';
import { HEATMAP_TEXT, SCORE_TEXT } from '@tcc/config/ui_text';
import { useGroupStore, visibleGroups } from '@/lib/groups/store';
import { findGroup, useScoreStore, useScoresFeed } from '@/lib/scores/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useUiStore } from '@/lib/ui-store';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useSendSubject } from '@/lib/workspace/send';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { fmtPct0, fmtScore, ScoresGate, scoreColor, UpdatedAgo } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const TIMEFRAME_IDS = Object.keys(TIMEFRAMES) as TimeframeId[];

interface HeatmapSettings {
  sortBy?: TimeframeId | null;
  showUnavailable?: boolean;
}

export function GroupHeatmapBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  const snapshots = useScoreStore((s) => s.snapshots);
  const groups = useGroupStore((s) => s.groups);
  const api = useWorkspaceStore((s) => s.api);
  const openEditor = useUiStore((s) => s.setGroupEditor);
  const send = useSendSubject(params);
  const settings = params.settings as HeatmapSettings;
  const sortBy = settings.sortBy ?? null;
  const showUnavailable = settings.showUnavailable ?? false;
  const save = (patch: HeatmapSettings) => api && setPanelSettings(api, panelId, { ...patch });

  const anySnap = TIMEFRAME_IDS.some((tf) => snapshots[tf]);
  const rows = useMemo(() => {
    const list = visibleGroups(groups).map((g) => ({
      group: g,
      scores: Object.fromEntries(
        TIMEFRAME_IDS.map((tf) => [tf, findGroup(snapshots[tf], g.id)]),
      ) as Record<TimeframeId, GroupScore | undefined>,
    }));
    if (sortBy) {
      list.sort((a, b) => (b.scores[sortBy]?.score ?? -1) - (a.scores[sortBy]?.score ?? -1));
    }
    return list;
  }, [groups, snapshots, sortBy]);
  const hasData = (r: (typeof rows)[number]) =>
    TIMEFRAME_IDS.some((tf) => r.scores[tf]?.score != null);
  const shown = showUnavailable ? rows : rows.filter(hasData);
  const hiddenCount = rows.length - rows.filter(hasData).length;
  const latest = Math.max(0, ...TIMEFRAME_IDS.map((tf) => snapshots[tf]?.computedAt ?? 0));

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <ScoresGate ready={anySnap}>
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
          <table className="w-full border-separate" style={{ borderSpacing: 2 }}>
            <thead>
              <tr>
                <th className="text-left font-normal">
                  <button
                    type="button"
                    className="px-1 text-[10px] tracking-[0.12em] uppercase"
                    style={{ color: sortBy ? themeColor('textFaint') : themeColor('textMuted') }}
                    onClick={() => save({ sortBy: null })}
                    title={HEATMAP_TEXT.sortDefault}
                  >
                    {HEATMAP_TEXT.group}
                  </button>
                </th>
                {TIMEFRAME_IDS.map((tf) => (
                  <th key={tf} className="font-normal">
                    <button
                      type="button"
                      className="w-full text-[10px] tracking-[0.12em] uppercase"
                      style={{
                        color: sortBy === tf ? themeColor('accent') : themeColor('textMuted'),
                      }}
                      onClick={() => save({ sortBy: tf })}
                      title={HEATMAP_TEXT.sortTitle}
                    >
                      {TIMEFRAMES[tf].label}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ group, scores }) => {
                const any = scores.intraday ?? scores.scalp ?? scores.swing;
                const subject = { kind: 'group' as const, id: group.id };
                return (
                  <tr key={group.id}>
                    <td className="max-w-0 pr-1">
                      <button
                        type="button"
                        className="flex w-full items-baseline gap-1.5 truncate rounded px-1 py-1 text-left hover:bg-[var(--tcc-color-surface-hover)]"
                        onClick={() => send?.(subject)}
                        title={send ? SCORE_TEXT.sendHint : SCORE_TEXT.linkFirst}
                      >
                        <span className="truncate" style={{ color: themeColor('text') }}>
                          {group.name}
                        </span>
                        <span
                          className="text-[10px]"
                          style={{ color: themeColor('textFaint') }}
                          title={HEATMAP_TEXT.membersTitle}
                        >
                          {HEATMAP_TEXT.members(any?.scored.length ?? 0, group.symbols.length)}
                        </span>
                      </button>
                    </td>
                    {TIMEFRAME_IDS.map((tf) => {
                      const s = scores[tf];
                      const score = s?.score ?? null;
                      return (
                        <td key={tf} className="p-0">
                          <button
                            type="button"
                            onClick={() => send?.(subject)}
                            className="block w-full rounded-sm py-1 text-center tabular-nums"
                            style={{
                              background: scoreColor(score),
                              color: score === null ? themeColor('textFaint') : themeColor('text'),
                              minWidth: 44,
                            }}
                            title={
                              score === null
                                ? SCORE_TEXT.noScore
                                : HEATMAP_TEXT.cellTitle(
                                    group.name,
                                    TIMEFRAMES[tf].label,
                                    fmtScore(score),
                                    s?.band ? SCORE_TEXT.bands[s.band]! : '',
                                    fmtPct0(s?.confidence),
                                  )
                            }
                          >
                            {fmtScore(score)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-1.5 text-[11px]"
          style={{ borderColor: themeColor('border'), color: themeColor('textFaint') }}
        >
          {hiddenCount > 0 && !showUnavailable && (
            <span>
              {HEATMAP_TEXT.hiddenUnavailable(hiddenCount)}{' '}
              <button
                type="button"
                className="underline"
                style={{ color: themeColor('textMuted') }}
                onClick={() => save({ showUnavailable: true })}
              >
                {HEATMAP_TEXT.showAll}
              </button>
            </span>
          )}
          {showUnavailable && hiddenCount > 0 && (
            <button
              type="button"
              className="underline"
              style={{ color: themeColor('textMuted') }}
              onClick={() => save({ showUnavailable: false })}
            >
              {HEATMAP_TEXT.hideUnavailable}
            </button>
          )}
          <span className="flex-1" />
          {latest > 0 && <UpdatedAgo at={latest} />}
          <button
            type="button"
            className="tcc-button rounded px-2 py-0.5"
            onClick={() => openEditor('')}
          >
            {HEATMAP_TEXT.editGroups}
          </button>
        </div>
      </ScoresGate>
    </div>
  );
}
