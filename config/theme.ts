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
    overlay: 'rgba(2, 4, 6, 0.72)', // Dialog backdrop
    shadow: 'rgba(0, 0, 0, 0.55)', // Floating panel / menu shadow
  },
  fonts: {
    display: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    data: 'ui-monospace, "SFMono-Regular", "Cascadia Mono", "Consolas", monospace',
  },
} as const;

export type ThemeColor = keyof typeof THEME.colors;
