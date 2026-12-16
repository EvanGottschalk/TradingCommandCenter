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

// Phase 8 perf stress test (Plans/6 §3.1): 16 visible live panels in a 4 × 4 grid. Not seeded into
// any section; the palette's perf action creates it as an ordinary (deletable) workspace.
const at = (ref: string, direction: 'right' | 'below') => ({ ref, direction }) as const;
const ETH: RecipeSubject = { kind: 'asset', symbol: 'ETH' };
const SOL: RecipeSubject = { kind: 'asset', symbol: 'SOL' };
const DOGE: RecipeSubject = { kind: 'asset', symbol: 'DOGE' };
export const PERF_STRESS_WORKSPACE: BuiltInWorkspace = {
  key: 'perfStress',
  name: 'Perf Stress (16 panels)',
  section: 'analysis',
  panels: [
    // Top row, left to right
    {
      ref: 'a1',
      type: 'priceChart',
      subject: BTC,
      timeframe: 'scalp',
      link: 'red',
      settings: { overlays: ['ema', 'vwap', 'bollinger'], panes: ['rsi', 'macd'] },
    },
    {
      ref: 'b1',
      type: 'priceChart',
      subject: BTC,
      timeframe: 'intraday',
      link: 'red',
      place: at('a1', 'right'),
    },
    { ref: 'c1', type: 'marketPulse', place: at('b1', 'right') },
    { ref: 'd1', type: 'newsFeed', place: at('c1', 'right') },
    // Columns, top to bottom
    { ref: 'a2', type: 'priceChart', subject: ETH, place: at('a1', 'below') },
    { ref: 'a3', type: 'priceChart', subject: SOL, place: at('a2', 'below') },
    { ref: 'a4', type: 'priceChart', subject: DOGE, place: at('a3', 'below') },
    { ref: 'b2', type: 'technicalSentiment', subject: BTC, link: 'red', place: at('b1', 'below') },
    { ref: 'b3', type: 'scorecard', subject: BTC, link: 'red', place: at('b2', 'below') },
    { ref: 'b4', type: 'derivatives', subject: BTC, link: 'red', place: at('b3', 'below') },
    { ref: 'c2', type: 'groupHeatmap', place: at('c1', 'below') },
    { ref: 'c3', type: 'screener', place: at('c2', 'below') },
    { ref: 'c4', type: 'breadth', subject: { kind: 'market' }, place: at('c3', 'below') },
    { ref: 'd2', type: 'forecast', subject: BTC, link: 'red', place: at('d1', 'below') },
    { ref: 'd3', type: 'riskSizer', subject: BTC, link: 'red', place: at('d2', 'below') },
    {
      ref: 'd4',
      type: 'correlationMatrix',
      subject: { kind: 'group', id: 'crypto-majors' },
      place: at('d3', 'below'),
    },
  ],
};

// Maximum number of workspaces reachable with Alt+Shift+1…9.
export const WORKSPACE_SHORTCUT_COUNT = 9;
