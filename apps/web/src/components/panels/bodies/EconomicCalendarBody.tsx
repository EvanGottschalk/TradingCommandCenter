'use client';

// Economic Calendar: this week's scheduled releases (Forex Factory), grouped by day, with an impact
// marker, a countdown for upcoming events, and forecast / previous values. Filters: minimum
// impact and currencies (the majors by default).
import { useMemo, useRef } from 'react';
import type { CalendarEvent } from '@tcc/data';
import { CALENDAR } from '@tcc/config/news';
import { THEME } from '@tcc/config/theme';
import { CALENDAR_TEXT } from '@tcc/config/ui_text';
import { useCalendar } from '@/lib/news/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useNow } from '@/lib/use-now';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { Message, Seg } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;
const MIN_IMPACTS = ['High', 'Medium', 'Low'] as const;
type MinImpact = (typeof MIN_IMPACTS)[number];
const RANK: Record<string, number> = { High: 3, Medium: 2, Low: 1, Holiday: 0 };
const CURRENCY_MODES = ['majors', 'all'] as const;
type CurrencyMode = (typeof CURRENCY_MODES)[number];

const IMPACT_COLOR: Record<string, string> = {
  High: C.bearish,
  Medium: C.warning,
  Low: C.textFaint,
  Holiday: C.accentAlt,
};

const dayKey = (t: number) => new Date(t).toDateString();
const dayLabel = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const timeLabel = (t: number) =>
  new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function EconomicCalendarBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  const state = useCalendar(visible);
  const api = useWorkspaceStore((s) => s.api);
  const now = useNow();
  const s = params.settings;
  const minImpact: MinImpact = MIN_IMPACTS.includes(s.minImpact as MinImpact)
    ? (s.minImpact as MinImpact)
    : 'Medium';
  const currencyMode: CurrencyMode = s.currencies === 'all' ? 'all' : 'majors';
  const save = (patch: Record<string, unknown>) => api && setPanelSettings(api, panelId, patch);

  const days = useMemo(() => {
    if (state.status !== 'ready') return [];
    const majors = new Set<string>(CALENDAR.defaultCurrencies);
    const shown = state.events.filter(
      (e) =>
        (RANK[e.impact]! >= RANK[minImpact]! || e.impact === 'Holiday') &&
        (currencyMode === 'all' || majors.has(e.currency) || e.currency === 'All'),
    );
    const out: { key: string; label: string; events: CalendarEvent[] }[] = [];
    for (const e of shown) {
      const key = dayKey(e.time);
      let day = out[out.length - 1];
      if (!day || day.key !== key) {
        day = { key, label: dayLabel(e.time), events: [] };
        out.push(day);
      }
      day.events.push(e);
    }
    return out;
  }, [state, minImpact, currencyMode]);

  const todayKey = dayKey(now);
  const tomorrowKey = dayKey(now + 86_400_000);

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
        <span
          className="text-[10px] tracking-[0.1em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {CALENDAR_TEXT.impact}
        </span>
        <Seg
          options={MIN_IMPACTS}
          value={minImpact}
          label={(v) => CALENDAR_TEXT.minImpact[v]!}
          onChange={(v) => save({ minImpact: v })}
        />
        <span
          className="text-[10px] tracking-[0.1em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {CALENDAR_TEXT.currencies}
        </span>
        <Seg
          options={CURRENCY_MODES}
          value={currencyMode}
          label={(v) =>
            v === 'all' ? CALENDAR_TEXT.allCurrencies : CALENDAR_TEXT.defaultCurrencies
          }
          title={(v) => (v === 'majors' ? CALENDAR.defaultCurrencies.join(', ') : '')}
          onChange={(v) => save({ currencies: v })}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
        {state.status === 'loading' ? (
          <Message>{CALENDAR_TEXT.loading}</Message>
        ) : state.status === 'error' ? (
          <Message>{CALENDAR_TEXT.failed}</Message>
        ) : days.length === 0 ? (
          <Message>{CALENDAR_TEXT.empty}</Message>
        ) : (
          days.map((day) => (
            <div key={day.key}>
              <div
                className="sticky top-0 z-10 pt-2 pb-1 text-[10px] tracking-[0.15em] uppercase"
                style={{
                  color: day.key === todayKey ? themeColor('accent') : themeColor('textFaint'),
                  background: themeColor('surface'),
                }}
              >
                {day.key === todayKey
                  ? CALENDAR_TEXT.today
                  : day.key === tomorrowKey
                    ? CALENDAR_TEXT.tomorrow
                    : day.label}
              </div>
              {day.events.map((e) => {
                const until = e.time - now;
                const past = until < 0;
                const soon = !past && until < CALENDAR.soonMinutes * 60_000;
                return (
                  <div
                    key={e.id}
                    className="flex items-center gap-2 border-b py-1"
                    style={{ borderColor: themeColor('border'), opacity: past ? 0.55 : 1 }}
                  >
                    <span
                      className="w-16 shrink-0 whitespace-nowrap tabular-nums"
                      style={{ color: themeColor('textMuted') }}
                    >
                      {e.allDay ? CALENDAR_TEXT.allDay : timeLabel(e.time)}
                    </span>
                    <span
                      className="inline-block h-2 w-2 shrink-0 rounded-full"
                      style={{ background: IMPACT_COLOR[e.impact] }}
                      title={CALENDAR_TEXT.impacts[e.impact]}
                    />
                    <span className="w-8 shrink-0" style={{ color: themeColor('textMuted') }}>
                      {e.currency}
                    </span>
                    <span
                      className="min-w-0 flex-1 truncate"
                      style={{ color: themeColor('text') }}
                      title={e.title}
                    >
                      {e.title}
                    </span>
                    <span
                      className="shrink-0 tabular-nums text-[10px]"
                      style={{ color: themeColor('textFaint') }}
                    >
                      {e.forecast && (
                        <span title={CALENDAR_TEXT.forecastTitle}>
                          {CALENDAR_TEXT.forecast} {e.forecast}{' '}
                        </span>
                      )}
                      {e.previous && (
                        <span title={CALENDAR_TEXT.previousTitle}>
                          {CALENDAR_TEXT.previous} {e.previous}
                        </span>
                      )}
                    </span>
                    <span
                      className="w-16 shrink-0 text-right text-[10px] tabular-nums"
                      style={{ color: soon ? themeColor('warning') : themeColor('textFaint') }}
                    >
                      {past ? CALENDAR_TEXT.past : e.allDay ? '' : CALENDAR_TEXT.countdown(until)}
                    </span>
                  </div>
                );
              })}
            </div>
          ))
        )}
        {state.status === 'ready' && (
          <div className="pt-2 text-[10px]" style={{ color: themeColor('textFaint') }}>
            {CALENDAR_TEXT.source}
          </div>
        )}
      </div>
    </div>
  );
}
