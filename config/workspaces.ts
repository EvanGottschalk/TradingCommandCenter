// Built-in workspaces per section (Features/1 - Panel & Workspace System.md §3.5).
// Each layout is a build recipe: the first panel is placed alone, and every later panel is placed
// relative to an earlier one (`place.ref`) in a direction. 'within' adds it as a tab in that frame.
// apps/web/src/lib/workspace/builtins.ts turns a recipe into a dockview layout.

import type { LinkColorId } from './link_colors';
import type { PanelTypeId } from './panels';
import type { TimeframeId } from './timeframes';
import type { WorkspaceSectionId } from './navigation';

export type RecipeSubject =
  { kind: 'market' } | { kind: 'group'; id: string } | { kind: 'asset'; symbol: string };

export interface RecipePanel {
  ref: string;
  type: PanelTypeId;
  subject?: RecipeSubject;
  timeframe?: TimeframeId;
  link?: LinkColorId | null;
  settings?: Record<string, unknown>;
  place?: { ref: string; direction: 'left' | 'right' | 'above' | 'below' | 'within' };
}

export interface BuiltInWorkspace {
  key: string;
  name: string;
  section: WorkspaceSectionId;
  panels: readonly RecipePanel[];
}

const BTC: RecipeSubject = { kind: 'asset', symbol: 'BTC' };

export const BUILT_IN_WORKSPACES: readonly BuiltInWorkspace[] = [
  {
    key: 'dayTrading',
    name: 'Day Trading',
    section: 'analysis',
    panels: [
      { ref: 'pulse', type: 'marketPulse' },
      {
        ref: 'chart',
        type: 'priceChart',
        subject: BTC,
        timeframe: 'scalp',
        link: 'red',
        place: { ref: 'pulse', direction: 'right' },
      },
      { ref: 'news', type: 'newsFeed', place: { ref: 'chart', direction: 'right' } },
      {
        ref: 'heatmap',
        type: 'groupHeatmap',
        link: 'red',
        place: { ref: 'pulse', direction: 'below' },
      },
      {
        ref: 'tech',
        type: 'technicalSentiment',
        subject: BTC,
        link: 'red',
        place: { ref: 'chart', direction: 'below' },
      },
      {
        ref: 'fund',
        type: 'fundamentalSentiment',
        subject: BTC,
        link: 'red',
        place: { ref: 'tech', direction: 'within' },
      },
      {
        ref: 'score',
        type: 'scorecard',
        subject: BTC,
        link: 'red',
        place: { ref: 'tech', direction: 'within' },
      },
      {
        ref: 'risk',
        type: 'riskSizer',
        subject: BTC,
        link: 'red',
        place: { ref: 'news', direction: 'below' },
      },
    ],
  },
  {
    key: 'marketScan',
    name: 'Market Scan',
    section: 'analysis',
    panels: [
      { ref: 'heatmap', type: 'groupHeatmap', link: 'red' },
      {
        ref: 'screener',
        type: 'screener',
        link: 'red',
        place: { ref: 'heatmap', direction: 'right' },
      },
      {
        ref: 'breadth',
        type: 'breadth',
        subject: { kind: 'market' },
        link: 'red',
        place: { ref: 'heatmap', direction: 'below' },
      },
      {
        ref: 'chart',
        type: 'priceChart',
        subject: BTC,
        link: 'red',
        place: { ref: 'screener', direction: 'below' },
      },
    ],
  },
  {
    key: 'newsDesk',
    name: 'News Desk',
    section: 'analysis',
    panels: [
      { ref: 'news', type: 'newsFeed' },
      {
        ref: 'fundMarket',
        type: 'fundamentalSentiment',
        subject: { kind: 'market' },
        place: { ref: 'news', direction: 'right' },
      },
      {
        ref: 'fundCrypto',
        type: 'fundamentalSentiment',
        subject: { kind: 'group', id: 'crypto-majors' },
        place: { ref: 'fundMarket', direction: 'below' },
      },
      {
        ref: 'fundIndices',
        type: 'fundamentalSentiment',
        subject: { kind: 'group', id: 'us-indices' },
        place: { ref: 'fundCrypto', direction: 'below' },
      },
      { ref: 'calendar', type: 'economicCalendar', place: { ref: 'news', direction: 'below' } },
      { ref: 'surge', type: 'alertsSurgeLog', place: { ref: 'calendar', direction: 'within' } },
    ],
  },
  {
    key: 'deepDive',
    name: 'Deep Dive',
    section: 'analysis',
    panels: [
      { ref: 'chartScalp', type: 'priceChart', subject: BTC, timeframe: 'scalp', link: 'red' },
      {
        ref: 'chartIntraday',
        type: 'priceChart',
        subject: BTC,
        timeframe: 'intraday',
        link: 'red',
        place: { ref: 'chartScalp', direction: 'right' },
      },
      {
        ref: 'chartSwing',
        type: 'priceChart',
        subject: BTC,
        timeframe: 'swing',
        link: 'red',
        place: { ref: 'chartIntraday', direction: 'right' },
      },
      {
        ref: 'techScalp',
        type: 'technicalSentiment',
        subject: BTC,
        timeframe: 'scalp',
        link: 'red',
        place: { ref: 'chartScalp', direction: 'below' },
      },
      {
        ref: 'techIntraday',
        type: 'technicalSentiment',
        subject: BTC,
        timeframe: 'intraday',
        link: 'red',
        place: { ref: 'chartIntraday', direction: 'below' },
      },
      {
        ref: 'techSwing',
        type: 'technicalSentiment',
        subject: BTC,
        timeframe: 'swing',
        link: 'red',
        place: { ref: 'chartSwing', direction: 'below' },
      },
      {
        ref: 'score',
        type: 'scorecard',
        subject: BTC,
        link: 'red',
        place: { ref: 'chartSwing', direction: 'right' },
      },
      {
        ref: 'deriv',
        type: 'derivatives',
        subject: BTC,
        link: 'red',
        place: { ref: 'score', direction: 'below' },
      },
    ],
  },
  {
    key: 'forecasting',
    name: 'Forecasting',
    section: 'analysis',
    panels: [
      { ref: 'forecast', type: 'forecast', subject: BTC, link: 'red' },
      {
        ref: 'chart',
        type: 'priceChart',
        subject: BTC,
        link: 'red',
        place: { ref: 'forecast', direction: 'right' },
      },
      {
        ref: 'risk',
        type: 'riskSizer',
        subject: BTC,
        link: 'red',
        place: { ref: 'chart', direction: 'below' },
      },
      { ref: 'journal', type: 'forecastJournal', place: { ref: 'forecast', direction: 'below' } },
    ],
  },
  {
    key: 'risk',
    name: 'Risk',
    section: 'analysis',
    panels: [
      { ref: 'risk', type: 'riskSizer', subject: BTC, link: 'red' },
      {
        ref: 'corr',
        type: 'correlationMatrix',
        subject: { kind: 'group', id: 'crypto-majors' },
        place: { ref: 'risk', direction: 'right' },
      },
      {
        ref: 'screener',
        type: 'screener',
        link: 'red',
        settings: { sortBy: 'expectedMove' },
        place: { ref: 'corr', direction: 'below' },
      },
    ],
  },
];

// Maximum number of workspaces reachable with Alt+Shift+1…9.
export const WORKSPACE_SHORTCUT_COUNT = 9;
