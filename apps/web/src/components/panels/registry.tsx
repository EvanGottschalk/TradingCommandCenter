'use client';

// Panel type → body component. Every type starts as a placeholder; later phases replace entries
// with real components (e.g. priceChart in Phase 2). Metadata lives in config/panels.ts.
import type { ComponentType } from 'react';
import type { PanelTypeId } from '@tcc/config/panels';
import type { PanelParams } from '@/lib/workspace/types';
import { PriceChartBody } from './bodies/PriceChartBody';
import { TechnicalSentimentBody } from './bodies/TechnicalSentimentBody';
import { PlaceholderBody } from './PlaceholderBody';

export interface PanelBodyProps {
  panelId: string;
  params: PanelParams;
}

export const PANEL_BODIES: Partial<Record<PanelTypeId, ComponentType<PanelBodyProps>>> = {
  priceChart: PriceChartBody,
  technicalSentiment: TechnicalSentimentBody,
};

/** Renders the body registered for the panel's type (or the placeholder). */
export function PanelBody(props: PanelBodyProps) {
  const Registered = PANEL_BODIES[props.params.type];
  return Registered ? <Registered {...props} /> : <PlaceholderBody {...props} />;
}
