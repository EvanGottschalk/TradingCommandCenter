'use client';
// Building blocks shared by the news panels: impact chips (diverging color, number always shown),
// asset chips that send to the link color, the feed status line, the gate message and Event Cards.
import type { ReactNode } from 'react';
import type { EventCard, FeedCluster, NewsFeed, Subject, SurgeEvent } from '@tcc/core';
import { SCORES_STATUS } from '@tcc/config/api_routes';
import { THEME } from '@tcc/config/theme';
import { NEWS_UI } from '@tcc/config/ui_config';
import { NEWS_TEXT, SURGE_TEXT } from '@tcc/config/ui_text';
import { useNewsStore } from '@/lib/news/store';
import { themeColor } from '@/lib/theme-vars';
import { useNow } from '@/lib/use-now';
import { Message } from '../scores/parts';

const C = THEME.colors;

/** Chip background for an impact (−100…+100): gray at 0, bullish/bearish toward ±impactFullAt. */
export function impactColor(impact: number): string {
  if (!impact) return C.scoreNeutral;
  const t = Math.min(1, Math.abs(impact) / NEWS_UI.impactFullAt);
  const pct = Math.round(NEWS_UI.impactMinMixPct + (100 - NEWS_UI.impactMinMixPct) * t);
  return `color-mix(in oklab, ${impact > 0 ? C.bullish : C.bearish} ${pct}%, ${C.scoreNeutral})`;
}

export const fmtImpact = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}`;
export const fmtMove = (pct: number) => `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;

export function ImpactChip({ impact, confidence }: { impact: number; confidence: number }) {
  return (
    <span
      className="inline-block min-w-9 shrink-0 rounded-sm px-1 text-center tabular-nums"
      style={{ background: impactColor(impact), color: themeColor('text') }}
      title={NEWS_TEXT.impactTitle(impact, confidence)}
    >
      {fmtImpact(impact)}
    </span>
  );
}

export function AssetChip({
  symbol,
  onSend,
}: {
  symbol: string;
  onSend: ((s: Subject) => void) | null;
}) {
  const style = { borderColor: themeColor('border'), color: themeColor('textMuted') };
  if (!onSend)
    return (
      <span className="rounded border px-1 text-[10px]" style={style}>
        {symbol}
      </span>
    );
  return (
    <button
      type="button"
      className="rounded border px-1 text-[10px] hover:opacity-80"
      style={style}
      title={NEWS_TEXT.sendTitle(symbol)}
      onClick={(e) => {
        e.stopPropagation();
        onSend({ kind: 'asset', symbol });
      }}
    >
      {symbol}
    </button>
  );
}

/** Shows the right message until the feed exists; then renders children. */
export function NewsGate({ children }: { children: ReactNode }) {
  const status = useNewsStore((s) => s.status);
  const feed = useNewsStore((s) => s.feed);
  if (feed) return <>{children}</>;
  if (status === null) return <Message>{NEWS_TEXT.loading}</Message>;
  if (status === SCORES_STATUS.noRedis) return <Message>{NEWS_TEXT.noRedis}</Message>;
  if (status === 'error') return <Message>{NEWS_TEXT.failed}</Message>;
  return <Message>{NEWS_TEXT.waiting}</Message>;
}

/** Surge Mode badge, feed health and LLM status. */
export function FeedStatus({ feed }: { feed: NewsFeed }) {
  const ok = feed.sources.filter((s) => s.ok).length;
  const lines = feed.sources
    .map((s) => `${s.ok ? '✓' : '✗'} ${s.name}${s.error ? ` (${s.error})` : ''}`)
    .join('\n');
  const llm = feed.llm;
  return (
    <span
      className="flex items-center gap-2 text-[10px]"
      style={{ color: themeColor('textFaint') }}
    >
      {feed.surgeMode.active && (
        <span
          className="rounded px-1 font-semibold"
          style={{ background: C.warning, color: C.background }}
          title={NEWS_TEXT.surgeModeTitle}
        >
          {NEWS_TEXT.surgeModeOn(feed.surgeMode.symbols.join(', '))}
        </span>
      )}
      <span title={NEWS_TEXT.sourcesTitle2(lines)}>
        {NEWS_TEXT.sourcesOk(ok, feed.sources.length)}
      </span>
      <span title={llm.enabled ? undefined : NEWS_TEXT.llmOffTitle}>
        {!llm.enabled
          ? NEWS_TEXT.llmOff
          : llm.capped
            ? NEWS_TEXT.llmCapped
            : NEWS_TEXT.llmStatus(`$${llm.spentUsd.toFixed(2)}`, `$${llm.capUsd.toFixed(0)}`)}
      </span>
    </span>
  );
}

/** The cluster a card names as its cause, looked up in the feed (may have aged out). */
function causeOf(card: EventCard): EventCard['candidates'][number] | undefined {
  return card.candidates.find((c) => c.clusterId === card.causeId);
}

/** A surge's Event Card: the move, the likely cause and the other candidates. */
export function EventCardView({
  event,
  onSend,
  compact = false,
}: {
  event: SurgeEvent;
  onSend: ((s: Subject) => void) | null;
  compact?: boolean;
}) {
  const now = useNow();
  const card = event.card;
  const cause = card ? causeOf(card) : undefined;
  const others = card ? card.candidates.filter((c) => c.clusterId !== card.causeId) : [];
  const accent = event.direction > 0 ? C.bullish : C.bearish;
  const active = event.status === 'active';
  return (
    <div
      className="rounded border p-2"
      style={{
        borderColor: active ? accent : themeColor('border'),
        background: `color-mix(in oklab, ${accent} ${active ? 10 : 4}%, ${C.surface})`,
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="font-semibold"
          style={{ color: themeColor('text') }}
          onClick={() => onSend?.({ kind: 'asset', symbol: event.symbol })}
          title={onSend ? NEWS_TEXT.sendTitle(event.symbol) : undefined}
        >
          {SURGE_TEXT.cardTitle(event.symbol, fmtMove(event.returnPct))}
        </button>
        <span style={{ color: themeColor('textMuted') }}>{SURGE_TEXT.window}</span>
        <span className="tabular-nums" style={{ color: themeColor('textMuted') }}>
          {SURGE_TEXT.zScore(event.peakZ.toFixed(1))} ·{' '}
          {SURGE_TEXT.volume(event.volumeRatio.toFixed(1))}
        </span>
        <span className="flex-1" />
        {event.simulated && (
          <span
            className="rounded px-1 text-[10px]"
            style={{ background: C.accentSoft, color: C.accent }}
          >
            {SURGE_TEXT.simulated}
          </span>
        )}
        <span
          className="text-[10px] uppercase"
          style={{ color: active ? accent : themeColor('textFaint') }}
        >
          {active ? SURGE_TEXT.active : SURGE_TEXT.ended}
        </span>
        <span className="text-[10px]" style={{ color: themeColor('textFaint') }}>
          {NEWS_TEXT.ago(now - event.startedAt)}
        </span>
      </div>
      <div className="mt-1.5 text-[11px] leading-snug">
        {!card || card.status === 'pending' ? (
          <span style={{ color: themeColor('textMuted') }}>{SURGE_TEXT.pending}</span>
        ) : cause ? (
          <>
            <div className="flex items-start gap-1.5">
              <span
                className="shrink-0 text-[10px] uppercase"
                style={{ color: themeColor('textFaint') }}
              >
                {SURGE_TEXT.cause}
              </span>
              <ImpactChip impact={cause.impact} confidence={cause.confidence} />
              <a
                href={cause.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:underline"
                style={{ color: themeColor('text') }}
              >
                {cause.title}
              </a>
            </div>
            <div className="mt-0.5 text-[10px]" style={{ color: themeColor('textFaint') }}>
              {cause.source} · {NEWS_TEXT.ago(now - cause.publishedAt)} ·{' '}
              {SURGE_TEXT.method[card.method]} ·{' '}
              {SURGE_TEXT.confidence(Math.round(card.confidence * 100))}
            </div>
            {card.explanation && (
              <div className="mt-1" style={{ color: themeColor('textMuted') }}>
                {card.explanation}
              </div>
            )}
          </>
        ) : (
          <span style={{ color: themeColor('textMuted') }}>
            {SURGE_TEXT.unexplained}
            {card.explanation ? ` ${card.explanation}` : ''}
          </span>
        )}
        {!compact && others.length > 0 && (
          <div className="mt-1.5">
            <div className="text-[10px] uppercase" style={{ color: themeColor('textFaint') }}>
              {SURGE_TEXT.otherCandidates}
            </div>
            {others.map((c) => (
              <div key={c.clusterId} className="mt-0.5 flex items-start gap-1.5">
                <ImpactChip impact={c.impact} confidence={c.confidence} />
                <a
                  href={c.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline"
                  style={{ color: themeColor('textMuted') }}
                >
                  {c.title}
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** One story row: impact chip, headline link, meta line with asset chips. */
export function StoryRow({
  story,
  now,
  onSend,
  right,
}: {
  story: FeedCluster;
  now: number;
  onSend: ((s: Subject) => void) | null;
  right?: ReactNode;
}) {
  const sourceNames = [...new Set(story.items.map((i) => i.source))].join(', ');
  return (
    <div
      className="flex items-start gap-2 border-b py-1.5"
      style={{ borderColor: themeColor('border') }}
    >
      <ImpactChip impact={story.impact} confidence={story.confidence} />
      <div className="min-w-0 flex-1">
        <a
          href={story.url}
          target="_blank"
          rel="noopener noreferrer"
          className="block leading-snug hover:underline"
          style={{ color: themeColor('text') }}
          title={story.summary ?? NEWS_TEXT.open}
        >
          {story.title}
        </a>
        <div
          className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]"
          style={{ color: themeColor('textFaint') }}
        >
          <span>{NEWS_TEXT.ago(now - story.firstSeen)}</span>
          <span>{story.source}</span>
          {story.sources > 1 && (
            <span title={NEWS_TEXT.sourcesTitle(sourceNames)}>
              · {NEWS_TEXT.sources(story.sources)}
            </span>
          )}
          {story.category && (
            <span>· {NEWS_TEXT.categories[story.category] ?? story.category}</span>
          )}
          {story.scope !== 'asset' && <span>· {NEWS_TEXT.scopes[story.scope]}</span>}
          {story.llm && (
            <span
              className="rounded px-0.5"
              style={{ background: C.accentSoft, color: C.accent }}
              title={NEWS_TEXT.llmBadgeTitle}
            >
              {NEWS_TEXT.llmBadge}
            </span>
          )}
          {story.tags.map((t) => (
            <AssetChip key={t} symbol={t} onSend={onSend} />
          ))}
        </div>
      </div>
      {right}
    </div>
  );
}
