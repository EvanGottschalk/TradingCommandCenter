// Optional LLM layer for the news pipeline (Plans/4 §3.3, §4): impact scoring of new story
// clusters (fast model, escalating to the strong model) and surge attribution. On only when
// ANTHROPIC_API_KEY is set; spend is tracked per UTC day in Redis against LLM.dailyCapUsd, and the
// rule-based scores are used whenever the LLM is off, capped or fails.
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import type { AttributionCandidate, LlmView, NewsCluster } from '@tcc/core';
import { LLM, type NewsScope } from '@tcc/config/news';
import { LLM_PROMPTS } from '@tcc/config/llm_prompts';

const HOUR = 3_600_000;
const SCOPES = ['asset', 'sector', 'market'] as const satisfies readonly NewsScope[];
// Server-side refusal fallback for the strong model (routes by refusal category).
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

const StoryScores = z.object({
  stories: z.array(
    z.object({
      id: z.string(),
      impact: z.number(),
      confidence: z.number(),
      scope: z.enum(SCOPES),
      assets: z.array(z.string()),
      half_life_hours: z.number(),
      summary: z.string(),
    }),
  ),
});

const Attribution = z.object({
  cause_id: z.string(),
  confidence: z.number(),
  explanation: z.string(),
});

const clamp = (v: number, lo: number, hi: number) =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

type Tier = 'fast' | 'strong';

export interface SurgeBrief {
  symbol: string;
  direction: 1 | -1;
  returnPct: number;
  z: number;
  startedAt: number;
}

export class LlmScorer {
  private readonly client: Anthropic;
  private scoredCount = 0;

  constructor(
    apiKey: string,
    private readonly redis: Redis,
    private readonly knownSymbols: () => readonly string[],
  ) {
    // The key is passed explicitly: the LLM layer is opt-in through ANTHROPIC_API_KEY only.
    this.client = new Anthropic({ apiKey });
  }

  get scored(): number {
    return this.scoredCount;
  }

  async spentToday(): Promise<number> {
    const v = await this.redis.get(LLM.redisSpendKey(utcDay())).catch(() => null);
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }

  /** True when a call of this tier still fits under today's cap. */
  async canSpend(tier: Tier): Promise<boolean> {
    return (await this.spentToday()) + LLM.estimateUsd[tier] <= LLM.dailyCapUsd;
  }

  private async record(model: string, usage: { input_tokens: number; output_tokens: number }) {
    const price =
      LLM.pricing[model] ??
      // Unknown (e.g. a fallback model): charge at the strong model's price, the highest listed.
      LLM.pricing[LLM.models.strong]!;
    const cost = (usage.input_tokens * price.input + usage.output_tokens * price.output) / 1e6;
    const key = LLM.redisSpendKey(utcDay());
    await this.redis
      .multi()
      .incrbyfloat(key, cost)
      .expire(key, LLM.spendTtlSec)
      .exec()
      .catch(() => {});
  }

  private async call<T>(
    tier: Tier,
    system: string,
    user: string,
    format: ReturnType<typeof betaZodOutputFormat<z.ZodType<T>>>,
    maxTokens: number,
  ): Promise<T | null> {
    if (!(await this.canSpend(tier))) return null;
    const model = LLM.models[tier];
    const strong = tier === 'strong';
    const response = await this.client.beta.messages.parse({
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { format, effort: LLM.effort[tier] },
      ...(strong ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
    });
    await this.record(response.model, response.usage);
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') return null;
    return response.parsed_output ?? null;
  }

  /** LLM views for clusters (fast model, then the strong one for high-impact/ambiguous ones). */
  async scoreClusters(clusters: readonly NewsCluster[]): Promise<Map<string, LlmView>> {
    const out = new Map<string, LlmView>();
    if (!clusters.length) return out;
    const symbols = this.knownSymbols();
    const known = new Set(symbols);
    const byId = new Map(clusters.map((c) => [c.id, c]));
    const run = async (tier: Tier, list: readonly NewsCluster[]) => {
      const lines = list.map((c) =>
        JSON.stringify({
          id: c.id,
          title: c.items[0]!.title,
          source: c.items[0]!.sourceName,
          sources: c.sources,
          published: new Date(c.firstSeen).toISOString(),
          tagged: c.tags,
        }),
      );
      const result = await this.call(
        tier,
        LLM_PROMPTS.scoreSystem(symbols),
        LLM_PROMPTS.scoreUser(lines),
        betaZodOutputFormat(StoryScores),
        LLM.maxTokens[tier],
      );
      for (const s of result?.stories ?? []) {
        if (!byId.has(s.id)) continue;
        out.set(s.id, {
          impact: Math.round(clamp(s.impact, -100, 100)),
          confidence: clamp(s.confidence, 0, 1),
          scope: s.scope,
          assets: s.assets.map((a) => a.toUpperCase()).filter((a) => known.has(a)),
          halfLifeMs: clamp(s.half_life_hours, 1, 168) * HOUR,
          summary: s.summary.slice(0, LLM.summaryMaxLength),
          model: LLM.models[tier],
          at: Date.now(),
        });
      }
    };
    await run('fast', clusters);
    const escalate = clusters.filter((c) => {
      const v = out.get(c.id);
      return (
        v &&
        (Math.abs(v.impact) >= LLM.escalateImpact || v.confidence < LLM.escalateBelowConfidence)
      );
    });
    if (escalate.length) await run('strong', escalate);
    this.scoredCount += out.size;
    return out;
  }

  /** Which candidate (if any) explains a surge, with a one-line explanation. */
  async attribute(
    surge: SurgeBrief,
    candidates: readonly AttributionCandidate[],
  ): Promise<{ causeId: string | null; confidence: number; explanation: string } | null> {
    if (!candidates.length) return null;
    const lines = candidates.map((c) =>
      JSON.stringify({
        id: c.clusterId,
        title: c.title,
        source: c.source,
        published: new Date(c.publishedAt).toISOString(),
        impact: c.impact,
      }),
    );
    const result = await this.call(
      'strong',
      LLM_PROMPTS.attributeSystem,
      LLM_PROMPTS.attributeUser(
        {
          symbol: surge.symbol,
          move: `${surge.returnPct >= 0 ? '+' : ''}${surge.returnPct.toFixed(2)}%`,
          z: surge.z.toFixed(1),
          startedAt: new Date(surge.startedAt).toISOString(),
        },
        lines,
      ),
      betaZodOutputFormat(Attribution),
      LLM.maxTokens.attribution,
    );
    if (!result) return null;
    const ids = new Set(candidates.map((c) => c.clusterId));
    return {
      causeId: ids.has(result.cause_id) ? result.cause_id : null,
      confidence: clamp(result.confidence, 0, 1),
      explanation: result.explanation.slice(0, LLM.summaryMaxLength),
    };
  }
}
