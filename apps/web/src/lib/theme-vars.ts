import type { CSSProperties } from 'react';
import { THEME } from '@tcc/config/theme';

const toKebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/**
 * Turn config/theme.ts into CSS custom properties, e.g. colors.textMuted → --tcc-color-text-muted.
 * Applied on <html> so every stylesheet and component can use var(--tcc-…).
 */
export function themeCssVars(): CSSProperties {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(THEME.colors)) {
    vars[`--tcc-color-${toKebab(key)}`] = value;
  }
  for (const [key, value] of Object.entries(THEME.fonts)) {
    vars[`--tcc-font-${toKebab(key)}`] = value;
  }
  return vars as CSSProperties;
}

/** Shorthand for referencing a theme color variable in inline styles. */
export const themeColor = (key: keyof typeof THEME.colors) => `var(--tcc-color-${toKebab(key)})`;

/** Shorthand for referencing a theme font variable in inline styles. */
export const themeFont = (key: keyof typeof THEME.fonts) => `var(--tcc-font-${toKebab(key)})`;
