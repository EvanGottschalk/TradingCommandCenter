import { THEME } from '@tcc/config/theme';
import { PANEL_CHROME } from '@tcc/config/ui_config';

const toKebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

/**
 * config/theme.ts as CSS custom properties, e.g. colors.textMuted → --tcc-color-text-muted.
 * Rendered as a `:root { … }` <style> tag in layout.tsx. A stylesheet (not an inline style) so
 * dockview copies it into popped-out panel windows.
 */
export function themeCssText(): string {
  const decls: string[] = [];
  for (const [key, value] of Object.entries(THEME.colors)) {
    decls.push(`--tcc-color-${toKebab(key)}: ${value};`);
  }
  for (const [key, value] of Object.entries(THEME.fonts)) {
    decls.push(`--tcc-font-${toKebab(key)}: ${value};`);
  }
  // Panel-system sizes from config/ui_config.ts, used by the dockview theme in globals.css.
  decls.push(`--tcc-dock-tabs-height: ${PANEL_CHROME.tabsHeight}px;`);
  decls.push(`--tcc-dock-tab-font-size: ${PANEL_CHROME.tabFontSize}px;`);
  decls.push(`--tcc-dock-radius: ${PANEL_CHROME.borderRadius}px;`);
  return `:root { ${decls.join(' ')} }`;
}

/** Shorthand for referencing a theme color variable in inline styles. */
export const themeColor = (key: keyof typeof THEME.colors) => `var(--tcc-color-${toKebab(key)})`;

/** Shorthand for referencing a theme font variable in inline styles. */
export const themeFont = (key: keyof typeof THEME.fonts) => `var(--tcc-font-${toKebab(key)})`;
