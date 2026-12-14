// Keyboard combo helpers. Combos are strings like 'Alt+Shift+Digit1': modifiers in the fixed order
// Ctrl, Alt, Shift, Meta, then the physical key code (KeyboardEvent.code). On macOS, Cmd counts as
// Ctrl (Premiere's Ctrl shortcuts are Cmd shortcuts on Mac).

import { KEY_DISPLAY_NAMES, MODIFIER_DISPLAY } from '@tcc/config/shortcuts';

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;
type Modifier = (typeof MODIFIER_ORDER)[number];

const MODIFIER_CODES = new Set([
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'ShiftLeft',
  'ShiftRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
]);

export interface KeyLike {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

export function isMacPlatform(platform: string): boolean {
  return /mac|iphone|ipad/i.test(platform);
}

/** Combo string for a key event, or null if only modifiers are pressed. */
export function comboFromEvent(e: KeyLike, isMac: boolean): string | null {
  if (!e.code || MODIFIER_CODES.has(e.code)) return null;
  const mods: Modifier[] = [];
  // On Mac, Cmd → Ctrl and the physical Control key → Meta.
  const ctrl = isMac ? e.metaKey : e.ctrlKey;
  const meta = isMac ? e.ctrlKey : e.metaKey;
  if (ctrl) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (meta) mods.push('Meta');
  return [...mods, e.code].join('+');
}

/** Put a hand-written combo into canonical modifier order (e.g. 'Shift+Alt+Digit1' → 'Alt+Shift+Digit1'). */
export function normalizeCombo(combo: string): string {
  const parts = combo.split('+').filter(Boolean);
  const code = parts.pop() ?? '';
  const mods = MODIFIER_ORDER.filter((m) => parts.includes(m));
  return [...mods, code].join('+');
}

export function keyDisplayName(code: string): string {
  const named = KEY_DISPLAY_NAMES[code];
  if (named) return named;
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^Numpad[0-9]$/.test(code)) return `Num ${code.slice(6)}`;
  return code;
}

/** Human-readable combo, e.g. 'Alt+Shift+1' (Windows) or '⌥⇧1' (Mac). */
export function formatCombo(combo: string, isMac: boolean): string {
  const parts = combo.split('+');
  const code = parts.pop() ?? '';
  const names = isMac ? MODIFIER_DISPLAY.mac : MODIFIER_DISPLAY.windows;
  const mods = parts.map((m) => names[m as Modifier] ?? m);
  const key = keyDisplayName(code);
  return isMac ? [...mods, key].join('') : [...mods, key].join('+');
}

/** True if the event target is somewhere the user is typing (shortcuts must not fire there). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as HTMLElement).closest !== 'function') return false;
  const el = target as HTMLElement;
  if (el.isContentEditable) return true;
  return (
    el.closest('input, textarea, select, [contenteditable="true"], [data-tcc-capture-keys]') !==
    null
  );
}
