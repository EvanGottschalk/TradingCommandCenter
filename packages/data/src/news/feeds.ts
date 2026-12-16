// Fetching news feeds and the economic calendar (keyless; config/news.ts). Requests carry a
// generic User-Agent and a timeout; responses are treated as untrusted text.
import { parseFeed, type RawNewsEntry } from '@tcc/core';
import { CALENDAR, NEWS, NEWS_USER_AGENT, type CalendarImpact } from '@tcc/config/news';
import { withHostSlot } from '../host-gate';

export class FeedError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

async function fetchText(url: string, accept: string): Promise<string> {
  let res: Response;
  try {
    res = await withHostSlot(url, () =>
      fetch(url, {
        headers: { 'user-agent': NEWS_USER_AGENT, accept },
        signal: AbortSignal.timeout(NEWS.requestTimeoutMs),
        redirect: 'follow',
      }),
    );
  } catch (err) {
    throw new FeedError(`request failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new FeedError(`HTTP ${res.status}`, res.status);
  }
  return res.text();
}

/** Entries of an RSS/Atom feed. */
export async function fetchFeed(url: string): Promise<RawNewsEntry[]> {
  const xml = await fetchText(
    url,
    'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
  );
  return parseFeed(xml);
}

// ---------------------------------------------------------------------------------------------
// Economic calendar (Forex Factory weekly JSON)
// ---------------------------------------------------------------------------------------------
export interface CalendarEvent {
  id: string;
  title: string;
  currency: string;
  time: number; // Epoch ms
  allDay: boolean;
  impact: CalendarImpact;
  forecast: string | null;
  previous: string | null;
}

interface RawCalendarEvent {
  title?: unknown;
  country?: unknown;
  date?: unknown;
  impact?: unknown;
  forecast?: unknown;
  previous?: unknown;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export function normalizeCalendar(raw: unknown): CalendarEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: CalendarEvent[] = [];
  for (const r of raw as RawCalendarEvent[]) {
    const title = str(r.title);
    const date = str(r.date);
    const time = date ? Date.parse(date) : NaN;
    if (!title || !Number.isFinite(time)) continue;
    const impactRaw = str(r.impact) ?? 'Low';
    const impact = (CALENDAR.impacts as readonly string[]).includes(impactRaw)
      ? (impactRaw as CalendarImpact)
      : 'Low';
    const currency = str(r.country) ?? '—';
    out.push({
      id: `${currency}|${title}|${time}`,
      title: title.slice(0, NEWS.titleMaxLength),
      currency,
      time,
      // Forex Factory marks all-day items (holidays, tentative) at midnight local time.
      allDay: impact === 'Holiday' || /T00:00:00/.test(date ?? ''),
      impact,
      forecast: str(r.forecast),
      previous: str(r.previous),
    });
  }
  return out.sort((a, b) => a.time - b.time);
}

export async function fetchCalendar(): Promise<CalendarEvent[]> {
  const text = await fetchText(CALENDAR.url, 'application/json');
  try {
    return normalizeCalendar(JSON.parse(text));
  } catch {
    throw new FeedError('calendar: invalid JSON');
  }
}
