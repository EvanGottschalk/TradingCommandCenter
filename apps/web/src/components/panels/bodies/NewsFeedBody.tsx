'use client';

// News Feed: the live story stream with signed impact chips, newest first. Surge Mode Event Cards
// are pinned on top while the surge is active (and for a while after). Stories can be limited to
// the panel's subject (its asset, a group's members, plus market-wide news) and to a minimum
// |impact|; asset chips send that asset to the panel's link color.
import { useMemo, useRef, useState } from 'react';
import type { FeedCluster, Subject } from '@tcc/core';
import { NEWS_UI } from '@tcc/config/ui_config';
import { NEWS_TEXT } from '@tcc/config/ui_text';
import { findGroup, useSnapshot } from '@/lib/scores/store';
import { useGroupStore } from '@/lib/groups/store';
import { useNewsFeed, useNewsStore } from '@/lib/news/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useNow } from '@/lib/use-now';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useSendSubject } from '@/lib/workspace/send';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { EventCardView, FeedStatus, NewsGate, StoryRow } from '../../news/parts';
import { Message, Seg } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';

const MIN_IMPACTS = NEWS_UI.minImpactOptions as readonly number[];

/** Symbols a subject covers (null = everything: the market). */
export function useSubjectSymbols(subject: Subject): Set<string> | null {
  const snap = useSnapshot('intraday');
  const groups = useGroupStore((s) => s.groups);
  return useMemo(() => {
    if (subject.kind === 'market') return null;
    if (subject.kind === 'asset') return new Set([subject.symbol.toUpperCase()]);
    const members =
      findGroup(snap, subject.id)?.members ??
      groups.find((g) => g.id === subject.id)?.symbols ??
      [];
    return new Set(members.map((m) => m.toUpperCase()));
  }, [subject, snap, groups]);
}

/** A story concerns the subject when it names one of its symbols or is market-wide. */
export function storyConcerns(story: FeedCluster, symbols: Set<string> | null): boolean {
  if (!symbols) return true;
  return story.scope === 'market' || story.tags.some((t) => symbols.has(t));
}

export function NewsFeedBody({ panelId, params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useNewsFeed(visible);
  const api = useWorkspaceStore((s) => s.api);
  const feed = useNewsStore((s) => s.feed);
  const send = useSendSubject(params);
  const now = useNow();
  const [filter, setFilter] = useState('');
  const s = params.settings;
  const minImpact = MIN_IMPACTS.includes(Number(s.minImpact)) ? Number(s.minImpact) : 0;
  const isMarket = params.subject.kind === 'market';
  const subjectOnly = !isMarket && s.subjectOnly !== false;
  const save = (patch: Record<string, unknown>) => api && setPanelSettings(api, panelId, patch);
  const symbols = useSubjectSymbols(params.subject);

  const stories = useMemo(() => {
    if (!feed) return [];
    const q = filter.trim().toLowerCase();
    return feed.clusters
      .filter(
        (c) =>
          Math.abs(c.impact) >= minImpact &&
          (!subjectOnly || storyConcerns(c, symbols)) &&
          (!q || c.title.toLowerCase().includes(q) || c.tags.some((t) => t.toLowerCase() === q)),
      )
      .slice(0, NEWS_UI.feedRows);
  }, [feed, filter, minImpact, subjectOnly, symbols]);

  const pinned = useMemo(
    () =>
      (feed?.surges ?? []).filter(
        (e) =>
          (e.status === 'active' ||
            (e.endedAt !== null && now - e.endedAt < NEWS_UI.pinEndedForMs)) &&
          (!subjectOnly || !symbols || symbols.has(e.symbol)),
      ),
    [feed, now, subjectOnly, symbols],
  );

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
          onChange={(e) => setFilter(e.target.value)}
          placeholder={NEWS_TEXT.filterPlaceholder}
          aria-label={NEWS_TEXT.filter}
          className="min-w-24 flex-1 rounded border bg-transparent px-1.5 py-0.5 outline-none"
          style={{ borderColor: themeColor('border'), color: themeColor('text') }}
        />
        <span
          className="text-[10px] tracking-[0.1em] uppercase"
          style={{ color: themeColor('textFaint') }}
        >
          {NEWS_TEXT.minImpact}
        </span>
        <Seg
          options={MIN_IMPACTS}
          value={minImpact}
          label={NEWS_TEXT.minImpactOption}
          onChange={(v) => save({ minImpact: v })}
        />
        {!isMarket && (
          <Seg
            options={['subject', 'all'] as const}
            value={subjectOnly ? 'subject' : 'all'}
            label={(v) => (v === 'subject' ? NEWS_TEXT.subjectOnly : NEWS_TEXT.scopeAll)}
            title={(v) => (v === 'subject' ? NEWS_TEXT.subjectOnlyTitle : '')}
            onChange={(v) => save({ subjectOnly: v === 'subject' })}
          />
        )}
      </div>
      <NewsGate>
        {feed && (
          <>
            <div
              className="flex items-center border-b px-2 py-1"
              style={{ borderColor: themeColor('border') }}
            >
              <FeedStatus feed={feed} />
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-2 pb-2">
              {pinned.length > 0 && (
                <div className="flex flex-col gap-1.5 pt-2">
                  {pinned.map((e) => (
                    <EventCardView key={e.id} event={e} onSend={send} />
                  ))}
                </div>
              )}
              {stories.length === 0 ? (
                <Message>{feed.clusters.length ? NEWS_TEXT.empty : NEWS_TEXT.emptyAll}</Message>
              ) : (
                stories.map((c) => <StoryRow key={c.id} story={c} now={now} onSend={send} />)
              )}
            </div>
          </>
        )}
      </NewsGate>
    </div>
  );
}
