'use client';

// Price Chart panel: candles + volume (lightweight-charts), history from /api/candles, live
// updates from the shared stream, and indicator overlays/panes (Phase 3). Hidden panels
// (background tabs, behind a maximized panel) stop streaming and reload when shown again.
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineStyle,
  TickMarkType,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { Candle } from '@tcc/core';
import {
  CHART_OVERLAYS,
  CHART_PANES,
  type ChartOverlayId,
  type ChartPaneId,
} from '@tcc/config/indicators';
import { DEFAULT_ASSET_SYMBOL } from '@tcc/config/panels';
import { THEME } from '@tcc/config/theme';
import { CANDLE_INTERVALS, INTERVAL_LABELS, INTERVAL_SECONDS } from '@tcc/config/timeframes';
import { API_ERROR_CODES } from '@tcc/config/api_routes';
import { MENUS, PRICE_CHART } from '@tcc/config/ui_config';
import { CHART_INDICATOR_TEXT, FORECAST_TEXT, PRICE_CHART_TEXT } from '@tcc/config/ui_text';
import { forecastsFor, useForecastLinks, type LevelSlot } from '@/lib/forecast/links';
import { openCandleFeed } from '@/lib/market/candle-feed';
import { ChartPlots } from '@/lib/market/chart-plots';
import { HistoryError } from '@/lib/market/history';
import {
  chartInterval,
  formatPercent,
  formatPrice,
  formatVolume,
  priceDecimals,
} from '@/lib/market/format';
import { useLiveStatus, type LiveStatus } from '@/lib/market/live';
import { buildPlots, chartIndicators, type PlotContext } from '@/lib/market/overlays';
import { PANEL_COMMAND_EVENT, type PanelCommandDetail } from '@/lib/workspace/dock';
import { setPanelSettings } from '@/lib/workspace/link-bus';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useElementSize } from '@/lib/use-element-size';
import { MenuHeading, MenuItem, MenuSeparator, Popover } from '../../ui/Popover';
import type { PanelBodyProps } from '../registry';

const C = THEME.colors;

type Load =
  | { key: string; ok: true; name: string; stale: boolean; last: Candle | undefined }
  | { key: string; ok: false; error: HistoryError };

interface ChartRefs {
  chart: IChartApi;
  candles: ISeriesApi<'Candlestick'>;
  volume: ISeriesApi<'Histogram'>;
  plots: ChartPlots;
}

interface Selection {
  overlays: ChartOverlayId[];
  panes: ChartPaneId[];
}

const toTime = (ts: number) => (ts / 1000) as UTCTimestamp;
const toBar = (c: Candle): CandlestickData => ({
  time: toTime(c.ts),
  open: c.open,
  high: c.high,
  low: c.low,
  close: c.close,
});
const toVolume = (c: Candle): HistogramData => ({
  time: toTime(c.ts),
  value: c.volume,
  color: (c.close >= c.open ? C.bullish : C.bearish) + PRICE_CHART.volumeOpacityHex,
});

// Axis labels in the browser's local time zone (lightweight-charts works in UTC seconds).
function formatTick(time: Time, type: TickMarkType, locale: string): string {
  const d = new Date((time as number) * 1000);
  switch (type) {
    case TickMarkType.Year:
      return String(d.getFullYear());
    case TickMarkType.Month:
      return d.toLocaleDateString(locale, { month: 'short' });
    case TickMarkType.DayOfMonth:
      return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
    default:
      return d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  }
}
const formatCrosshairTime = (time: Time) =>
  new Date((time as number) * 1000).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

const STATUS_COLOR: Record<LiveStatus, string> = {
  live: C.bullish,
  connecting: C.warning,
  offline: C.textFaint,
};
/** Forecast levels from linked Forecast panels (Plans/5 §5). */
const LEVEL_COLOR: Record<LevelSlot, string> = {
  lower: C.bearish,
  upper: C.bullish,
  target: C.accent,
};

const STATUS_TEXT: Record<LiveStatus, string> = {
  live: PRICE_CHART_TEXT.live,
  connecting: PRICE_CHART_TEXT.connecting,
  offline: PRICE_CHART_TEXT.offline,
};

export function PriceChartBody({ panelId, params }: PanelBodyProps) {
  const symbol = params.subject.kind === 'asset' ? params.subject.symbol : DEFAULT_ASSET_SYMBOL;
  const interval = chartInterval(params.timeframe, params.settings);
  const key = `${symbol}|${interval}`;
  const selection = useMemo(() => chartIndicators(params.settings), [params.settings]);
  const api = useWorkspaceStore((s) => s.api);
  const status = useLiveStatus(symbol);

  const hostRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLButtonElement>(null);
  const chartRef = useRef<ChartRefs | null>(null);
  const barsRef = useRef<Candle[]>([]);
  const plotCtxRef = useRef<PlotContext | null>(null);
  const selectionRef = useRef<Selection>(selection);
  const { visible } = useElementSize(hostRef);

  const [load, setLoad] = useState<Load | null>(null);
  const [live, setLive] = useState<{ key: string; bar: Candle } | null>(null);
  const [hover, setHover] = useState<Candle | null>(null);
  const [retry, setRetry] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  // Create the chart once.
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: C.surface },
        textColor: C.textMuted,
        fontFamily: THEME.fonts.data,
        attributionLogo: true, // Required attribution for lightweight-charts (Apache-2.0 NOTICE)
        panes: { separatorColor: C.border, separatorHoverColor: C.borderStrong },
      },
      grid: {
        vertLines: { color: C.border + PRICE_CHART.gridOpacityHex },
        horzLines: { color: C.border + PRICE_CHART.gridOpacityHex },
      },
      rightPriceScale: { borderColor: C.border },
      timeScale: {
        borderColor: C.border,
        timeVisible: true,
        secondsVisible: false,
        rightOffset: PRICE_CHART.rightOffsetBars,
        tickMarkFormatter: formatTick,
      },
      crosshair: { mode: CrosshairMode.Normal },
      localization: { timeFormatter: formatCrosshairTime },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: C.bullish,
      downColor: C.bearish,
      wickUpColor: C.bullish,
      wickDownColor: C.bearish,
      borderVisible: false,
    });
    candles.priceScale().applyOptions({ scaleMargins: PRICE_CHART.candleScaleMargins });
    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: '',
      priceFormat: { type: 'volume' },
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volume
      .priceScale()
      .applyOptions({ scaleMargins: { top: PRICE_CHART.volumeScaleTopMargin, bottom: 0 } });

    const onMove = (p: MouseEventParams) => {
      const bar = p.seriesData.get(candles) as CandlestickData | undefined;
      const vol = p.seriesData.get(volume) as HistogramData | undefined;
      setHover(
        bar && 'open' in bar
          ? {
              ts: (bar.time as number) * 1000,
              open: bar.open,
              high: bar.high,
              low: bar.low,
              close: bar.close,
              volume: vol?.value ?? 0,
            }
          : null,
      );
    };
    chart.subscribeCrosshairMove(onMove);
    chartRef.current = { chart, candles, volume, plots: new ChartPlots(chart, candles) };
    return () => {
      chart.unsubscribeCrosshairMove(onMove);
      chart.remove();
      chartRef.current = null;
    };
  }, []);

  // Levels of Forecast panels on this chart's link color and asset, drawn as price lines.
  const published = useForecastLinks((s) => s.published);
  const pick = useForecastLinks((s) => s.pick);
  const linkColor = params.linkColor;
  const linked = useMemo(
    () => forecastsFor(published, linkColor, symbol),
    [published, linkColor, symbol],
  );
  useEffect(() => {
    const refs = chartRef.current;
    if (!refs) return;
    const lines = linked.flatMap((f) =>
      f.levels.map((l) =>
        refs.candles.createPriceLine({
          price: l.price,
          color: LEVEL_COLOR[l.slot],
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: FORECAST_TEXT.levelTag[l.slot] ?? '',
        }),
      ),
    );
    return () => lines.forEach((line) => refs.candles.removePriceLine(line));
  }, [linked]);

  // While a linked Forecast panel is picking a level, a click here sends the clicked price.
  const picking = !!pick && !!linkColor && pick.color === linkColor && pick.symbol === symbol;
  useEffect(() => {
    const refs = chartRef.current;
    if (!refs || !picking) return;
    const onClick = (p: MouseEventParams) => {
      if (!p.point) return;
      const price = refs.candles.coordinateToPrice(p.point.y);
      if (price !== null && Number.isFinite(price) && price > 0)
        useForecastLinks.getState().deliver(price);
    };
    refs.chart.subscribeClick(onClick);
    return () => refs.chart.unsubscribeClick(onClick);
  }, [picking]);

  // = / - / \ (Premiere Timeline zoom keys) arrive as panel commands.
  useEffect(() => {
    const onCommand = (e: Event) => {
      const { panelId: target, command } = (e as CustomEvent<PanelCommandDetail>).detail;
      const timeScale = chartRef.current?.chart.timeScale();
      if (target !== panelId || !timeScale) return;
      if (command === 'zoomFit') {
        timeScale.fitContent();
        return;
      }
      const current = timeScale.options().barSpacing;
      const next =
        command === 'zoomIn' ? current * PRICE_CHART.zoomStep : current / PRICE_CHART.zoomStep;
      timeScale.applyOptions({
        barSpacing: Math.min(PRICE_CHART.maxBarSpacing, Math.max(PRICE_CHART.minBarSpacing, next)),
      });
    };
    window.addEventListener(PANEL_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(PANEL_COMMAND_EVENT, onCommand);
  }, [panelId]);

  // Indicator choice changed: redraw the plots on the bars already loaded.
  useEffect(() => {
    selectionRef.current = selection;
    const refs = chartRef.current;
    const ctx = plotCtxRef.current;
    if (!refs || !ctx || !barsRef.current.length) return;
    const bars = barsRef.current;
    refs.plots.draw(
      buildPlots(bars, ctx, selection.overlays, selection.panes),
      bars.map((b) => b.ts),
      INTERVAL_SECONDS[ctx.interval] * 1000,
      priceDecimals(bars[bars.length - 1]!.close),
    );
  }, [selection]);

  // History, then live updates, for the current symbol + interval while visible.
  useEffect(() => {
    if (!visible) return;
    const intervalMs = INTERVAL_SECONDS[interval] * 1000;
    let plotTimer: ReturnType<typeof setTimeout> | null = null;
    const plotsFor = (bars: Candle[], ctx: PlotContext) =>
      buildPlots(bars, ctx, selectionRef.current.overlays, selectionRef.current.panes);

    const stop = openCandleFeed(symbol, interval, {
      onHistory: (history, bars) => {
        const refs = chartRef.current;
        if (!refs) return;
        barsRef.current = bars;
        const ctx: PlotContext = { interval, assetClass: history.assetClass };
        plotCtxRef.current = ctx;
        const decimals = priceDecimals(bars[bars.length - 1]?.close ?? 1);
        refs.candles.applyOptions({
          priceFormat: { type: 'price', precision: decimals, minMove: 10 ** -decimals },
        });
        refs.candles.setData(bars.map(toBar));
        refs.volume.setData(bars.map(toVolume));
        refs.plots.draw(
          plotsFor(bars, ctx),
          bars.map((b) => b.ts),
          intervalMs,
          decimals,
        );
        refs.chart.timeScale().setVisibleLogicalRange({
          from: bars.length - PRICE_CHART.initialVisibleBars,
          to: bars.length + PRICE_CHART.rightOffsetBars,
        });
        setLoad({
          key,
          ok: true,
          name: history.name,
          stale: history.stale,
          last: bars[bars.length - 1],
        });
      },
      onBar: (bar, _isNew, bars) => {
        const refs = chartRef.current;
        if (!refs) return;
        refs.candles.update(toBar(bar));
        refs.volume.update(toVolume(bar));
        setLive({ key, bar });
        if (plotTimer) return;
        plotTimer = setTimeout(() => {
          plotTimer = null;
          const ctx = plotCtxRef.current;
          if (!ctx || !chartRef.current) return;
          chartRef.current.plots.update(
            plotsFor(bars, ctx),
            bars.map((b) => b.ts),
            intervalMs,
          );
        }, PRICE_CHART.indicatorThrottleMs);
      },
      onError: (error) => setLoad({ key, ok: false, error }),
    });

    return () => {
      stop();
      if (plotTimer) clearTimeout(plotTimer);
      barsRef.current = [];
      plotCtxRef.current = null;
    };
  }, [symbol, interval, key, visible, retry]);

  const current = load?.key === key ? load : null;
  const legendBar =
    hover ?? (live?.key === key ? live.bar : current?.ok ? current.last : undefined) ?? null;
  const decimals = priceDecimals(legendBar?.close ?? 1);
  const change =
    legendBar && legendBar.open ? (legendBar.close - legendBar.open) / legendBar.open : 0;
  const activeCount = selection.overlays.length + selection.panes.length;

  const chooseInterval = (iv: (typeof CANDLE_INTERVALS)[number]) => {
    if (api) setPanelSettings(api, panelId, { interval: iv, intervalFor: params.timeframe });
  };
  const toggleOverlay = (id: ChartOverlayId) => {
    if (!api) return;
    const next = selection.overlays.includes(id)
      ? selection.overlays.filter((o) => o !== id)
      : [...selection.overlays, id];
    setPanelSettings(api, panelId, { overlays: next, panes: selection.panes });
  };
  const togglePane = (id: ChartPaneId) => {
    if (!api) return;
    const next = selection.panes.includes(id)
      ? selection.panes.filter((p) => p !== id)
      : [...selection.panes, id];
    setPanelSettings(api, panelId, { overlays: selection.overlays, panes: next });
  };

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-2 py-1 text-[11px]"
        style={{ fontFamily: themeFont('data') }}
      >
        <div className="flex gap-0.5" role="group" aria-label={PRICE_CHART_TEXT.intervalLabel}>
          {CANDLE_INTERVALS.map((iv) => (
            <button
              key={iv}
              type="button"
              className="tcc-seg rounded px-1.5 py-0.5"
              data-active={iv === interval || undefined}
              onClick={() => chooseInterval(iv)}
            >
              {INTERVAL_LABELS[iv]}
            </button>
          ))}
        </div>
        <button
          ref={menuRef}
          type="button"
          className="tcc-seg rounded px-1.5 py-0.5"
          data-active={menuOpen || undefined}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((o) => !o)}
        >
          {CHART_INDICATOR_TEXT.button}
          {activeCount ? ` · ${activeCount}` : ''}
        </button>
        <Popover
          anchorRef={menuRef}
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          width={MENUS.width}
        >
          <MenuHeading>{CHART_INDICATOR_TEXT.overlaysHeading}</MenuHeading>
          {CHART_OVERLAYS.map((id) => (
            <MenuItem
              key={id}
              label={CHART_INDICATOR_TEXT.overlays[id]}
              checked={selection.overlays.includes(id)}
              onSelect={() => toggleOverlay(id)}
            />
          ))}
          <MenuSeparator />
          <MenuHeading>{CHART_INDICATOR_TEXT.panesHeading}</MenuHeading>
          {CHART_PANES.map((id) => (
            <MenuItem
              key={id}
              label={CHART_INDICATOR_TEXT.panes[id]}
              checked={selection.panes.includes(id)}
              onSelect={() => togglePane(id)}
            />
          ))}
        </Popover>
        {legendBar && (
          <div className="flex flex-wrap gap-x-2" style={{ color: themeColor('textMuted') }}>
            <span style={{ color: themeColor('text') }}>
              {symbol}
              {current?.ok && current.name ? (
                <span style={{ color: themeColor('textFaint') }}> · {current.name}</span>
              ) : null}
            </span>
            <span>
              {PRICE_CHART_TEXT.legendOpen} {formatPrice(legendBar.open, decimals)}
            </span>
            <span>
              {PRICE_CHART_TEXT.legendHigh} {formatPrice(legendBar.high, decimals)}
            </span>
            <span>
              {PRICE_CHART_TEXT.legendLow} {formatPrice(legendBar.low, decimals)}
            </span>
            <span>
              {PRICE_CHART_TEXT.legendClose}{' '}
              <span style={{ color: change >= 0 ? C.bullish : C.bearish }}>
                {formatPrice(legendBar.close, decimals)} ({formatPercent(change)})
              </span>
            </span>
            <span>
              {PRICE_CHART_TEXT.legendVolume} {formatVolume(legendBar.volume)}
            </span>
          </div>
        )}
        <div className="flex-1" />
        {current?.ok && current.stale && (
          <span style={{ color: themeColor('warning') }}>{PRICE_CHART_TEXT.stale}</span>
        )}
        <span
          className="flex items-center gap-1"
          style={{ color: themeColor('textMuted') }}
          title={status === 'offline' ? PRICE_CHART_TEXT.offlineHint : undefined}
        >
          <span
            className="inline-block h-1.5 w-1.5 rounded-full"
            style={{
              background: STATUS_COLOR[status],
              boxShadow: status === 'live' ? `0 0 6px ${STATUS_COLOR.live}` : undefined,
            }}
          />
          {STATUS_TEXT[status]}
        </span>
      </div>

      <div className={`relative min-h-0 flex-1 ${picking ? 'cursor-crosshair' : ''}`}>
        <div ref={hostRef} className="absolute inset-0" />
        {picking && (
          <div
            className="pointer-events-none absolute top-2 left-1/2 z-10 -translate-x-1/2 rounded border px-2 py-0.5 text-[11px]"
            style={{
              background: themeColor('surfaceRaised'),
              borderColor: themeColor('accent'),
              color: themeColor('accent'),
              fontFamily: themeFont('data'),
            }}
          >
            {FORECAST_TEXT.picking}
          </div>
        )}
        {!current && (
          <Overlay>
            <span style={{ color: themeColor('textMuted') }}>{PRICE_CHART_TEXT.loading}</span>
          </Overlay>
        )}
        {current && !current.ok && (
          <Overlay>
            {current.error.code === API_ERROR_CODES.unknownSymbol ? (
              <>
                <span style={{ color: themeColor('text') }}>
                  {PRICE_CHART_TEXT.unknownSymbol} {symbol}
                </span>
                {current.error.equitiesUnavailable && (
                  <span className="max-w-sm" style={{ color: themeColor('textMuted') }}>
                    {PRICE_CHART_TEXT.equityKeysHint}
                  </span>
                )}
              </>
            ) : (
              <>
                <span style={{ color: themeColor('danger') }}>{PRICE_CHART_TEXT.loadFailed}</span>
                <button
                  type="button"
                  className="tcc-button rounded px-3 py-1 text-xs"
                  onClick={() => setRetry((n) => n + 1)}
                >
                  {PRICE_CHART_TEXT.retry}
                </button>
              </>
            )}
          </Overlay>
        )}
        {current?.ok && !current.last && (
          <Overlay>
            <span style={{ color: themeColor('textMuted') }}>{PRICE_CHART_TEXT.noData}</span>
          </Overlay>
        )}
      </div>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-xs"
      style={{ background: themeColor('surface') }}
    >
      {children}
    </div>
  );
}
