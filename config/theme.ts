// Color and font tokens for the "alien computer" look. Every key becomes a CSS variable
// (colors.textMuted → --tcc-color-text-muted) via apps/web/src/lib/theme-vars.ts.
// The dockview (panel system) theme in apps/web/src/app/globals.css maps onto these variables.

export const THEME = {
  colors: {
    background: '#05070a', // App background (near-black)
    surface: '#0b0f14', // Panel content background
    surfaceRaised: '#111821', // Menus, dialogs, panel headers
    surfaceHover: '#17212d', // Hovered menu items / buttons
    border: '#1b2430', // Hairline borders
    borderStrong: '#2a3747', // Emphasized borders (focused panel, inputs)
    text: '#e6edf3', // Primary text
    textMuted: '#7d8a99', // Secondary text
    textFaint: '#4c5866', // Disabled text, hints
    accent: '#3ee6c1', // Primary luminous accent
    accentSoft: 'rgba(62, 230, 193, 0.14)', // Accent backgrounds (selection, drop zones)
    accentAlt: '#7c5cff', // Secondary accent
    danger: '#ff5c7a', // Errors, destructive actions
    warning: '#ffb84d', // Warnings (e.g. local-only storage)
    bullish: '#3ee68a', // Up / bullish
    bearish: '#ff4d6d', // Down / bearish
    scoreNeutral: '#2b333d', // Gray midpoint of the bearish ↔ bullish score scale (heatmap cells)
    // Correlation Matrix diverging scale (−1 ↔ gray ↔ +1). Deliberately not red/green: a
    // correlation is not bullish or bearish. The midpoint is scoreNeutral.
    corrPositive: '#ff9f43', // Moves together (concentration risk)
    corrNegative: '#4da3ff', // Moves opposite (hedge)
    overlay: 'rgba(2, 4, 6, 0.72)', // Dialog backdrop
    shadow: 'rgba(0, 0, 0, 0.55)', // Floating panel / menu shadow
  },
  fonts: {
    display: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    data: 'ui-monospace, "SFMono-Regular", "Cascadia Mono", "Consolas", monospace',
  },
} as const;

export type ThemeColor = keyof typeof THEME.colors;

// Price Chart indicator line colors (used directly by the chart canvas, not as CSS variables).
export const INDICATOR_COLORS = {
  emaStack: ['#ffd23f', '#4da3ff', '#b07cff', '#e6edf3'], // Matches INDICATOR_PARAMS.emaStack order
  bollinger: '#4da3ff',
  bollingerMiddle: '#4da3ff88',
  keltner: '#b07cff',
  vwap: '#ffb84d',
  vwapBands: '#ffb84d66',
  supertrendUp: '#3ee68a',
  supertrendDown: '#ff4d6d',
  ichimokuTenkan: '#4da3ff',
  ichimokuKijun: '#ff4d6d',
  ichimokuSpanA: '#3ee68a99',
  ichimokuSpanB: '#ff4d6d99',
  pivot: '#7d8a99',
  support: '#3ee68a',
  resistance: '#ff4d6d',
  oscillator: '#3ee6c1', // Main line in indicator panes (RSI, MACD, %K, ADX, ATR, OBV)
  oscillatorSignal: '#ffb84d', // Signal / %D / −DI
  oscillatorAlt: '#7c5cff', // +DI
  guide: '#4c5866', // Overbought / oversold / zero guide lines
  histogramUp: '#3ee68a88',
  histogramDown: '#ff4d6d88',
} as const;
