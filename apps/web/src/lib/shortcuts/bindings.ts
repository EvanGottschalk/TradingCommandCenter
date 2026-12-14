// Effective key bindings = config defaults (config/shortcuts.ts) + the user's overrides.
import { SHORTCUT_ACTIONS } from '@tcc/config/shortcuts';
import { usePrefsStore } from '../workspace/prefs';
import { formatCombo, isMacPlatform, normalizeCombo } from './keys';

/** actionId → combo ('' = explicitly unassigned). Overrides replace the action's primary key. */
export function effectiveBindings(overrides: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, action] of Object.entries(SHORTCUT_ACTIONS)) {
    const override = overrides[id];
    out[id] = override !== undefined ? override : normalizeCombo(action.keys[0] ?? '');
  }
  return out;
}

/** combo → actionId for lookups on keydown. */
export function comboMap(overrides: Record<string, string>): Map<string, string> {
  const map = new Map<string, string>();
  for (const [id, combo] of Object.entries(effectiveBindings(overrides))) {
    if (combo && !map.has(combo)) map.set(combo, id);
  }
  return map;
}

let macCache: boolean | null = null;
export function isMac(): boolean {
  if (macCache === null) {
    macCache =
      typeof navigator !== 'undefined' && isMacPlatform(navigator.platform || navigator.userAgent);
  }
  return macCache;
}

/** Display label for an action's current shortcut, e.g. "`" or "Alt+Shift+1". */
export function useBindingLabel(actionId: string): string {
  const overrides = usePrefsStore((s) => s.shortcutOverrides);
  const combo = effectiveBindings(overrides)[actionId];
  return combo ? formatCombo(combo, isMac()) : '';
}
