'use client';

// Fundamental Sentiment: the subject's FA score (the news component of its score on the panel's
// timeframe) and the stories behind it, ranked by how much each still counts: impact ×
// confidence × time decay × how directly it concerns the subject. Each row shows its decayed
// weight, source credibility and confirmations (distinct sources).
import { useMemo, useRef } from 'react';
import { decayedWeight, scoreBand, storyWeight, type FeedCluster } from '@tcc/core';
import type { AssetClass } from '@tcc/config/assets';
import type { ScoreBandId } from '@tcc/config/scoring';
import { NEWS_UI } from '@tcc/config/ui_config';
import { FUNDAMENTAL_TEXT, NUMBER_TEXT } from '@tcc/config/ui_text';
import { useNewsFeed, useNewsStore } from '@/lib/news/store';
import { useScoresFeed } from '@/lib/scores/store';
import { useSubjectScore } from '@/lib/scores/subject';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { useNow } from '@/lib/use-now';
import { useSendSubject } from '@/lib/workspace/send';
import { NewsGate, StoryRow } from '../../news/parts';
import { Message, ScoreBar, ScoreValue, SectionTitle } from '../../scores/parts';
import type { PanelBodyProps } from '../registry';
import { storyConcerns, useSubjectSymbols } from './NewsFeedBody';

interface Ranked {
  story: FeedCluster;
  weight: number; // Decay (0–1)
  relevance: number; // impact × confidence × decay × relation, signed
}

export function FundamentalSentimentBody({ params }: PanelBodyProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { visible } = useElementSize(rootRef);
  useScoresFeed(visible);
  useNewsFeed(visible);
  const scored = useSubjectScore(params.subject, params.timeframe, visible);
  const feed = useNewsStore((s) => s.feed);
  const symbols = useSubjectSymbols(params.subject);
  const send = useSendSubject(params);
  const now = useNow();

  const result = scored.result;
  const fa = result?.score.components.news ?? null;
  const assetClass: AssetClass | null = result?.kind === 'asset' ? result.score.assetClass : null;

  const ranked: Ranked[] = useMemo(() => {
    if (!feed) return [];
    const subject = params.subject;
    return feed.clusters
      .flatMap((story) => {
        // Same weighting as the score: planted stories (weight 0) and damped kinds included.
        if (!story.impact || !story.scoreWeight) return [];
        const relation =
          subject.kind === 'asset' && assetClass
            ? storyWeight(story, subject.symbol.toUpperCase(), assetClass)
            : storyConcerns(story, symbols)
              ? story.tags.some((t) => symbols?.has(t))
                ? 1
                : 0.3
              : 0;
        if (!relation) return [];
        const weight = decayedWeight(story, now);
        return [
          {
            story,
            weight,
            relevance:
              (story.impact / 100) * story.confidence * weight * relation * story.scoreWeight,
          },
        ];
      })
      .sort((a, b) => Math.abs(b.relevance) - Math.abs(a.relevance))
      .slice(0, NEWS_UI.fundamentalStories);
  }, [feed, params.subject, assetClass, symbols, now]);

  const bullish = ranked.filter((r) => r.relevance > 0).length;
  const bearish = ranked.filter((r) => r.relevance < 0).length;

  return (
    <div
      ref={rootRef}
      className="flex h-full flex-col overflow-auto px-3 pb-3 text-xs"
      style={{ fontFamily: themeFont('data') }}
    >
      <SectionTitle>{FUNDAMENTAL_TEXT.score}</SectionTitle>
      {fa === null ? (
        <div style={{ color: themeColor('textMuted') }}>{FUNDAMENTAL_TEXT.noScore}</div>
      ) : (
        <div className="flex items-center gap-3" title={FUNDAMENTAL_TEXT.scoreTitle}>
          <ScoreValue score={fa} band={scoreBand(fa).id as ScoreBandId} size="lg" />
          <div className="min-w-16 flex-1">
            <ScoreBar score={fa} />
          </div>
        </div>
      )}
      <div className="mt-1 flex gap-3 text-[11px]" style={{ color: themeColor('textMuted') }}>
        <span>
          {FUNDAMENTAL_TEXT.bullishStories}{' '}
          <span style={{ color: themeColor('bullish') }}>{bullish}</span>
        </span>
        <span>
          {FUNDAMENTAL_TEXT.bearishStories}{' '}
          <span style={{ color: themeColor('bearish') }}>{bearish}</span>
        </span>
      </div>
      <SectionTitle>{FUNDAMENTAL_TEXT.stories}</SectionTitle>
      <NewsGate>
        {ranked.length === 0 ? (
          <Message>{FUNDAMENTAL_TEXT.storiesEmpty}</Message>
        ) : (
          ranked.map(({ story, weight }) => (
            <StoryRow
              key={story.id}
              story={story}
              now={now}
              onSend={send}
              right={
                <div
                  className="shrink-0 text-right text-[10px] leading-tight tabular-nums"
                  style={{ color: themeColor('textFaint') }}
                >
                  <div title={FUNDAMENTAL_TEXT.weightTitle}>
                    {FUNDAMENTAL_TEXT.weight} {Math.round(weight * 100)}
                    {NUMBER_TEXT.percent}
                  </div>
                  <div>
                    {FUNDAMENTAL_TEXT.credibility} {Math.round(story.credibility * 100)}
                    {NUMBER_TEXT.percent}
                  </div>
                  <div>
                    {FUNDAMENTAL_TEXT.halfLife(
                      FUNDAMENTAL_TEXT.hours(story.halfLifeMs / 3_600_000),
                    )}
                  </div>
                </div>
              }
            />
          ))
        )}
      </NewsGate>
    </div>
  );
}
