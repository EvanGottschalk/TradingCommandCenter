// Keyboard shortcuts, based on Adobe Premiere Pro defaults (Features/1 - Panel & Workspace System.md §3.6).
// Combos use physical key codes (KeyboardEvent.code) with modifiers in the order Ctrl+Alt+Shift+Meta,
// e.g. 'Alt+Shift+Digit1'. On macOS, Cmd is treated as Ctrl and Opt as Alt.
// Users can remap any action in the Keyboard Shortcuts editor (Ctrl+Alt+K).
// TODO (Phase 1 verification task): confirm every `premiere` mapping against Premiere Pro's current
// default key map on Windows and macOS.

import { PANEL_TYPES, type PanelTypeId } from './panels';
import { WORKSPACE_SHORTCUT_COUNT } from './workspaces';

export const SHORTCUT_CATEGORIES = {
  panels: 'Panels',
  workspaces: 'Workspaces',
  navigation: 'Navigation',
  chart: 'Price Chart',
  app: 'Application',
} as const;

export type ShortcutCategory = keyof typeof SHORTCUT_CATEGORIES;

export interface ShortcutAction {
  label: string;
  category: ShortcutCategory;
  keys: readonly string[];
  /** Premiere Pro command this mirrors, if any. */
  premiere?: string;
}

const panelTypeBySlot = (slot: number): PanelTypeId | undefined =>
  (Object.keys(PANEL_TYPES) as PanelTypeId[]).find(
    (id) => (PANEL_TYPES[id] as { shiftSlot?: number }).shiftSlot === slot,
  );

const workspaceActions = Object.fromEntries(
  Array.from({ length: WORKSPACE_SHORTCUT_COUNT }, (_, i) => [
    `workspace${i + 1}`,
    {
      label: `Switch to workspace ${i + 1}`,
      category: 'workspaces',
      keys: [`Alt+Shift+Digit${i + 1}`],
      premiere: `Workspace ${i + 1}`,
    } satisfies ShortcutAction,
  ]),
);

const focusActions = Object.fromEntries(
  Array.from({ length: 9 }, (_, i) => {
    const type = panelTypeBySlot(i + 1);
    return [
      `focusPanel${i + 1}`,
      {
        label: type ? `Focus ${PANEL_TYPES[type].title}` : `Focus panel slot ${i + 1}`,
        category: 'panels',
        keys: [`Shift+Digit${i + 1}`],
        premiere: `Shift+${i + 1} panel focus`,
      } satisfies ShortcutAction,
    ];
  }),
);

export const SHORTCUT_ACTIONS: Record<string, ShortcutAction> = {
  maximizeUnderCursor: {
    label: 'Maximize / restore panel under cursor',
    category: 'panels',
    keys: ['Backquote'],
    premiere: 'Maximize or Restore Frame Under Cursor',
  },
  maximizeActive: {
    label: 'Maximize / restore active panel',
    category: 'panels',
    keys: ['Shift+Backquote'],
    premiere: 'Maximize or Restore Active Frame',
  },
  toggleFullScreen: {
    label: 'Toggle full screen',
    category: 'app',
    keys: ['Ctrl+Backquote'],
    premiere: 'Toggle Full Screen',
  },
  ...workspaceActions,
  resetWorkspace: {
    label: 'Reset to saved layout',
    category: 'workspaces',
    keys: ['Alt+Shift+Digit0'],
    premiere: 'Reset to Saved Layout',
  },
  ...focusActions,
  nextTab: {
    label: 'Next panel in frame',
    category: 'navigation',
    keys: ['Ctrl+Shift+Period'],
  },
  prevTab: {
    label: 'Previous panel in frame',
    category: 'navigation',
    keys: ['Ctrl+Shift+Comma'],
  },
  chartZoomIn: { label: 'Zoom in', category: 'chart', keys: ['Equal'], premiere: 'Zoom In' },
  chartZoomOut: { label: 'Zoom out', category: 'chart', keys: ['Minus'], premiere: 'Zoom Out' },
  chartZoomFit: {
    label: 'Zoom to fit',
    category: 'chart',
    keys: ['Backslash'],
    premiere: 'Zoom to Sequence',
  },
  undo: { label: 'Undo layout change', category: 'app', keys: ['Ctrl+KeyZ'], premiere: 'Undo' },
  redo: {
    label: 'Redo layout change',
    category: 'app',
    keys: ['Ctrl+Shift+KeyZ'],
    premiere: 'Redo',
  },
  commandPalette: { label: 'Command palette', category: 'app', keys: ['Ctrl+KeyK'] },
  shortcutEditor: {
    label: 'Keyboard shortcuts',
    category: 'app',
    keys: ['Ctrl+Alt+KeyK'],
    premiere: 'Keyboard Shortcuts',
  },
};

// Combos a browser tab cannot capture; the editor refuses to assign them.
export const BROWSER_RESERVED_COMBOS = [
  'Ctrl+KeyW',
  'Ctrl+KeyN',
  'Ctrl+KeyT',
  'Ctrl+Tab',
  'Ctrl+Shift+Tab',
  'Ctrl+Shift+KeyN',
  'Ctrl+Shift+KeyT',
  'Ctrl+Shift+KeyW',
  'Ctrl+KeyL',
  'Ctrl+KeyR',
  'F5',
  'F11',
] as const;

// How key codes are shown to users. Codes not listed fall back to KeyX → X, DigitN → N.
export const KEY_DISPLAY_NAMES: Record<string, string> = {
  Backquote: '`',
  Equal: '=',
  Minus: '-',
  Backslash: '\\',
  Period: '.',
  Comma: ',',
  Slash: '/',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Space: 'Space',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
};

// Modifier display names per platform.
export const MODIFIER_DISPLAY = {
  windows: { Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' },
  mac: { Ctrl: '⌘', Alt: '⌥', Shift: '⇧', Meta: '⌃' },
} as const;
