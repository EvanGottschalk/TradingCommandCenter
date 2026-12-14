'use client';
// Draws a PlotSet (overlays.ts) on a lightweight-charts chart: one series per plot line, each
// indicator pane below the price pane, guide lines in panes and price levels on the candles.

import {
  HistogramSeries,
  LineSeries,
  LineStyle,
  LineType,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type HistogramData,
  type UTCTimestamp,
  type WhitespaceData,
} from 'lightweight-charts';
import type { ChartPaneId } from '@tcc/config/indicators';
import { INDICATOR_COLORS } from '@tcc/config/theme';
import { PRICE_CHART } from '@tcc/config/ui_config';
import { barTime, orderedPanes, type PlotLine, type PlotSet } from './overlays';

type PlotSeries = ISeriesApi<'Line'> | ISeriesApi<'Histogram'>;
type Point = LineData | HistogramData | WhitespaceData;

// Panes whose values are prices (use the candle precision) or volumes.
const PRICE_PANES: readonly ChartPaneId[] = ['atr', 'macd'];
const VOLUME_PANES: readonly ChartPaneId[] = ['obv'];

export class ChartPlots {
  private series = new Map<string, { api: PlotSeries; line: PlotLine }>();
  private guides: { series: PlotSeries; line: IPriceLine }[] = [];
  private levels: IPriceLine[] = [];
  private layout = '';
  private levelKey = '';
  private lastTs: number | null = null;
  private precision = 2;

  constructor(
    private readonly chart: IChartApi,
    private readonly candles: ISeriesApi<'Candlestick'>,
  ) {}

  /** Redraw everything (history loaded, indicators or symbol changed). */
  draw(plots: PlotSet, ts: readonly number[], intervalMs: number, precision: number) {
    this.precision = precision;
    const layout = plots.lines.map((l) => `${l.pane}:${l.key}`).join('|');
    if (layout !== this.layout) this.rebuild(plots);
    this.layout = layout;
    for (const line of plots.lines) {
      const entry = this.series.get(line.key);
      if (!entry) continue;
      entry.line = line;
      this.applyFormat(entry.api, line);
      const points: Point[] = [];
      const offset = line.offset ?? 0;
      for (let i = 0; i < line.values.length; i++)
        points.push(this.point(line, ts, i, offset, intervalMs));
      entry.api.setData(points as never[]);
    }
    this.setLevels(plots);
    this.lastTs = ts[ts.length - 1] ?? null;
  }

  /** Live update: re-plot from the last drawn bar onward. */
  update(plots: PlotSet, ts: readonly number[], intervalMs: number) {
    const layout = plots.lines.map((l) => `${l.pane}:${l.key}`).join('|');
    const from = this.lastTs === null ? -1 : ts.lastIndexOf(this.lastTs);
    if (layout !== this.layout || from < 0) {
      this.draw(plots, ts, intervalMs, this.precision);
      return;
    }
    for (const line of plots.lines) {
      const entry = this.series.get(line.key);
      if (!entry) continue;
      const offset = line.offset ?? 0;
      for (let i = from; i < line.values.length; i++) {
        entry.api.update(this.point(line, ts, i, offset, intervalMs) as never);
      }
    }
    this.setLevels(plots);
    this.lastTs = ts[ts.length - 1] ?? null;
  }

  /** Remove every plot series, guide, level and indicator pane. */
  clear() {
    for (const { api } of this.series.values()) this.chart.removeSeries(api);
    this.series.clear();
    this.guides = [];
    for (const l of this.levels) this.candles.removePriceLine(l);
    this.levels = [];
    this.levelKey = '';
    for (let p = this.chart.panes().length - 1; p > 0; p--) this.chart.removePane(p);
    this.layout = '';
    this.lastTs = null;
  }

  private rebuild(plots: PlotSet) {
    this.clear();
    const panes = orderedPanes(
      plots.lines.map((l) => l.pane).filter((p): p is ChartPaneId => p !== 'price'),
    );
    for (const line of plots.lines) {
      const paneIndex = line.pane === 'price' ? 0 : panes.indexOf(line.pane) + 1;
      const common = {
        lastValueVisible: line.pane !== 'price',
        priceLineVisible: false,
      };
      const api: PlotSeries =
        line.type === 'histogram'
          ? this.chart.addSeries(HistogramSeries, { ...common, color: line.color }, paneIndex)
          : this.chart.addSeries(
              LineSeries,
              {
                ...common,
                color: line.color,
                lineWidth: line.width,
                lineStyle: line.dashed ? LineStyle.Dashed : LineStyle.Solid,
                lineType: line.steps ? LineType.WithSteps : LineType.Simple,
                crosshairMarkerVisible: line.pane !== 'price',
              },
              paneIndex,
            );
      this.series.set(line.key, { api, line });
    }
    this.chart.panes().forEach((pane, i) => {
      if (i > 0) pane.setStretchFactor(PRICE_CHART.indicatorPaneStretch);
    });
    for (const g of plots.guides) {
      const first = plots.lines.find((l) => l.pane === g.pane);
      const series = first && this.series.get(first.key)?.api;
      if (!series) continue;
      const line = series.createPriceLine({
        price: g.price,
        color: INDICATOR_COLORS.guide,
        lineWidth: 1,
        lineStyle: LineStyle.Dotted,
        axisLabelVisible: false,
      });
      this.guides.push({ series, line });
    }
  }

  private applyFormat(api: PlotSeries, line: PlotLine) {
    if (line.pane === 'price' || PRICE_PANES.includes(line.pane)) {
      api.applyOptions({
        priceFormat: { type: 'price', precision: this.precision, minMove: 10 ** -this.precision },
      });
    } else if (VOLUME_PANES.includes(line.pane)) {
      api.applyOptions({ priceFormat: { type: 'volume' } });
    }
  }

  private point(
    line: PlotLine,
    ts: readonly number[],
    i: number,
    offset: number,
    intervalMs: number,
  ): Point {
    const time = (barTime(ts, i + offset, intervalMs) / 1000) as UTCTimestamp;
    const value = line.values[i]!;
    if (!Number.isFinite(value)) return { time };
    const color = line.colors?.[i];
    return color ? { time, value, color } : { time, value };
  }

  private setLevels(plots: PlotSet) {
    const key = plots.levels.map((l) => `${l.key}:${l.price}`).join('|');
    if (key === this.levelKey) return;
    this.levelKey = key;
    for (const l of this.levels) this.candles.removePriceLine(l);
    this.levels = plots.levels.map((l) =>
      this.candles.createPriceLine({
        price: l.price,
        color: l.color,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: l.title,
      }),
    );
  }
}
