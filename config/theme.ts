// Color and font tokens for the "alien computer" look.
// Phase 0 holds only the base tokens used by the placeholder, 404, error and loading pages.
// Phase 1 expands this into the full design system (panel chrome, link colors, drop zones, etc.).

export const THEME = {
  colors: {
    background: '#05070a', // App background (near-black)
    surface: '#0b0f14', // Panel/card background
    border: '#1b2430', // Hairline borders
    text: '#e6edf3', // Primary text
    textMuted: '#7d8a99', // Secondary text
    accent: '#3ee6c1', // Primary luminous accent
    accentAlt: '#7c5cff', // Secondary accent
    danger: '#ff5c7a', // Errors
  },
  fonts: {
    display: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
    data: 'ui-monospace, "SFMono-Regular", "Cascadia Mono", "Consolas", monospace',
  },
} as const;
