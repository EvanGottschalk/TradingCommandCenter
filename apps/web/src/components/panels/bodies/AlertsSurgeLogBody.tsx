'use client';

// Alerts / Surge Log: every Surge Mode event, newest first: time, asset, 15m move, z-score, status
// and the attributed cause. Clicking a row opens its Event Card; the asset name sends that asset
// to the panel's link color. (User-defined alerts are on the to-do list.)
import { useRef, useState } from 'react';
import { THEME } from '@tcc/config/theme';
import { NEWS_UI } from '@tcc/config/ui_config';
import { SURGE_TEXT } from '@tcc/config/ui_text';
import { useNewsFeed, useNewsStore } from '@/lib/news/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useSendSubject } from '@/lib/workspace/send';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { EventCardView, fmtMove, NewsGate } from '../../news/parts';
import { Message, Seg } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const SHOW = ['all', 'active'] as const;
type Show = (typeof SHOW)[number];

const timeLabel = (t: number) =>
  new Date(t).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function AlertsSurgeLogBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useNewsFeed(visible);
  const api = useWorkspaceStore((s) => s.api);
  const feed = useNewsStore((s) => s.feed);
  const send = useSendSubject(params);
  const [open, setOpen] = useState<string | null>(null);
  const s = params.settings;
  const show: Show = s.show === 'active' ? 'active' : 'all';
  const hideSimulated = s.hideSimulated === true;
  const save = (patch: Record<string, unknown>) => api && setPanelSettings(api, panelId, patch);

  const events = (feed?.surges ?? [])
    .filter((e) => (show === 'all' || e.status === 'active') && (!hideSimulated || !e.simulated))
    .slice(0, NEWS_UI.surgeLogRows);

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
        <Seg
          options={SHOW}
          value={show}
          label={(v) => (v === 'all' ? SURGE_TEXT.showAll : SURGE_TEXT.showActiveOnly)}
          onChange={(v) => save({ show: v })}
        />
        <label className="flex items-center gap-1" style={{ color: themeColor('textMuted') }}>
          <input
            type="checkbox"
            checked={hideSimulated}
            onChange={(e) => save({ hideSimulated: e.target.checked })}
          />
          {SURGE_TEXT.filterSimulated}
        </label>
      </div>
      <NewsGate>
        <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
          {events.length === 0 ? (
            <Message>
              {SURGE_TEXT.logEmpty}
              <br />
              <span style={{ color: themeColor('textFaint') }}>{SURGE_TEXT.logEmptyDev}</span>
            </Message>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr
                  className="text-left text-[10px] uppercase"
                  style={{ color: themeColor('textFaint') }}
                >
                  <th className="py-1 font-normal">{SURGE_TEXT.columns.time}</th>
                  <th className="font-normal">{SURGE_TEXT.columns.symbol}</th>
                  <th className="text-right font-normal">{SURGE_TEXT.columns.move}</th>
                  <th className="text-right font-normal">{SURGE_TEXT.columns.z}</th>
                  <th className="pl-2 font-normal">{SURGE_TEXT.columns.cause}</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => {
                  const cause = e.card?.candidates.find((c) => c.clusterId === e.card?.causeId);
                  const color = e.direction > 0 ? C.bullish : C.bearish;
                  const isOpen = open === e.id;
                  return [
                    <tr
                      key={e.id}
                      className="cursor-pointer border-t hover:opacity-90"
                      style={{ borderColor: themeColor('border') }}
                      onClick={() => setOpen(isOpen ? null : e.id)}
                    >
                      <td
                        className="py-1 whitespace-nowrap tabular-nums"
                        style={{ color: themeColor('textMuted') }}
                      >
                        {e.status === 'active' && (
                          <span
                            className="mr-1 inline-block h-1.5 w-1.5 rounded-full"
                            style={{ background: color }}
                            title={SURGE_TEXT.active}
                          />
                        )}
                        {timeLabel(e.startedAt)}
                      </td>
                      <td>
                        <button
                          type="button"
                          style={{ color: themeColor('text') }}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            send?.({ kind: 'asset', symbol: e.symbol });
                          }}
                        >
                          {e.symbol}
                        </button>
                        {e.simulated && (
                          <span className="ml-1 text-[9px]" style={{ color: C.accent }}>
                            {SURGE_TEXT.simulated}
                          </span>
                        )}
                      </td>
                      <td className="text-right tabular-nums" style={{ color }}>
                        {fmtMove(e.returnPct)}
                      </td>
                      <td
                        className="text-right tabular-nums"
                        style={{ color: themeColor('textMuted') }}
                      >
                        {e.peakZ.toFixed(1)}
                      </td>
                      <td
                        className="max-w-0 truncate pl-2"
                        style={{ color: themeColor('textMuted') }}
                      >
                        {!e.card || e.card.status === 'pending'
                          ? SURGE_TEXT.pending
                          : (cause?.title ?? SURGE_TEXT.unexplained)}
                      </td>
                    </tr>,
                    isOpen && (
                      <tr key={`${e.id}-card`}>
                        <td colSpan={5} className="pb-2">
                          <EventCardView event={e} onSend={send} />
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          )}
        </div>
      </NewsGate>
    </div>
  );
}
