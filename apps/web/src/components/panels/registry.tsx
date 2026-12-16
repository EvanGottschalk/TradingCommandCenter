'use client';

// Panel type → body component. Every type starts as a placeholder; later phases replace entries
// with real components (e.g. priceChart in Phase 2). Metadata lives in config/panels.ts.
import type { ComponentType } from 'react';
import type { PanelTypeId } from '@tcc/config/panels';
import type { PanelParams } from '@/lib/workspace/types';
import { AlertsSurgeLogBody } from './bodies/AlertsSurgeLogBody';
import { BreadthBody } from './bodies/BreadthBody';
import { CorrelationMatrixBody } from './bodies/CorrelationMatrixBody';
import { DerivativesBody } from './bodies/DerivativesBody';
import { EconomicCalendarBody } from './bodies/EconomicCalendarBody';
import { ForecastBody } from './bodies/ForecastBody';
import { ForecastJournalBody } from './bodies/ForecastJournalBody';
import { FundamentalSentimentBody } from './bodies/FundamentalSentimentBody';
import { GroupHeatmapBody } from './bodies/GroupHeatmapBody';
import { MarketPulseBody } from './bodies/MarketPulseBody';
import { NewsFeedBody } from './bodies/NewsFeedBody';
import { PriceChartBody } from './bodies/PriceChartBody';
import { RiskSizerBody } from './bodies/RiskSizerBody';
import { ScorecardBody } from './bodies/ScorecardBody';
import { ScreenerBody } from './bodies/ScreenerBody';
import { TechnicalSentimentBody } from './bodies/TechnicalSentimentBody';
import { PanelErrorBoundary } from './PanelErrorBoundary';
import { PlaceholderBody } from './PlaceholderBody';

export interface PanelBodyProps {
  panelId: string;
  params: PanelParams;
}

export const PANEL_BODIES: Partial<Record<PanelTypeId, ComponentType<PanelBodyProps>>> = {
  priceChart: PriceChartBody,
  technicalSentiment: TechnicalSentimentBody,
  marketPulse: MarketPulseBody,
  groupHeatmap: GroupHeatmapBody,
  screener: ScreenerBody,
  scorecard: ScorecardBody,
  breadth: BreadthBody,
  derivatives: DerivativesBody,
  riskSizer: RiskSizerBody,
  correlationMatrix: CorrelationMatrixBody,
  newsFeed: NewsFeedBody,
  fundamentalSentiment: FundamentalSentimentBody,
  economicCalendar: EconomicCalendarBody,
  alertsSurgeLog: AlertsSurgeLogBody,
  forecast: ForecastBody,
  forecastJournal: ForecastJournalBody,
};

/** Renders the body registered for the panel's type (or the placeholder), isolated so a crash
 *  stays inside this panel. */
export function PanelBody(props: PanelBodyProps) {
  const Registered = PANEL_BODIES[props.params.type];
  return (
    <PanelErrorBoundary name={props.params.type}>
      {Registered ? <Registered {...props} /> : <PlaceholderBody {...props} />}
    </PanelErrorBoundary>
  );
}
