// Rule-based impact scoring (config/news.ts → IMPACT_RULES, RULE_SCORING) and the blend with an
// optional LLM view.

import { CLUSTER, IMPACT_RULES, LLM, RULE_SCORING, type NewsScope } from '@tcc/config/news';
import type { LlmView } from './types';

export interface RuleImpact {
  impact: number;
  confidence: number;
  halfLifeMs: number;
  category: string | null;
  matched: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Impact of a headline (plus optional summary) from the lexicon. */
export function ruleImpact(text: string, credibility: number, scope: NewsScope): RuleImpact {
  const hits = IMPACT_RULES.filter((r) => r.pattern.test(text));
  if (!hits.length) {
    return {
      impact: 0,
      confidence: clamp(credibility * RULE_SCORING.unmatchedConfidence, 0, 1),
      halfLifeMs: RULE_SCORING.halfLifeMs[scope],
      category: null,
      matched: 0,
    };
  }
  const sorted = [...hits].sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const top = sorted[0]!;
  const rest = sorted.slice(1).reduce((s, r) => s + r.points, 0);
  return {
    impact: Math.round(clamp(top.points + RULE_SCORING.secondaryShare * rest, -100, 100)),
    confidence: clamp(credibility * RULE_SCORING.matchedConfidence, 0, 1),
    halfLifeMs: top.halfLifeMs ?? RULE_SCORING.halfLifeMs[scope],
    category: top.category,
    matched: hits.length,
  };
}

/** Confirmation multiplier for a story told by `sources` distinct sources. */
export function confirmationBoost(sources: number): number {
  return Math.min(
    CLUSTER.confirmationCap,
    1 + CLUSTER.confirmationBoost * Math.max(0, sources - 1),
  );
}

/** Rules blended with the LLM view (when present), then raised by confirmations. */
export function effectiveImpact(
  rule: { impact: number; confidence: number; halfLifeMs: number },
  llm: LlmView | null,
  sources: number,
): { impact: number; confidence: number; halfLifeMs: number } {
  const w = llm ? LLM.llmWeight : 0;
  const impact = llm ? w * llm.impact + (1 - w) * rule.impact : rule.impact;
  const confidence = llm ? w * llm.confidence + (1 - w) * rule.confidence : rule.confidence;
  const halfLifeMs = llm ? llm.halfLifeMs : rule.halfLifeMs;
  const boost = confirmationBoost(sources);
  return {
    impact: Math.round(clamp(impact * boost, -100, 100)),
    confidence: clamp(confidence * boost, 0, 1),
    halfLifeMs,
  };
}
