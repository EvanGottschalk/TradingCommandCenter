import { describe, expect, it } from 'vitest';
import { comboFromEvent, formatCombo, keyDisplayName, normalizeCombo } from './keys';

const ev = (
  code: string,
  mods: Partial<Record<'ctrl' | 'alt' | 'shift' | 'meta', boolean>> = {},
) => ({
  code,
  ctrlKey: !!mods.ctrl,
  altKey: !!mods.alt,
  shiftKey: !!mods.shift,
  metaKey: !!mods.meta,
});

describe('comboFromEvent', () => {
  it('uses physical codes and canonical modifier order', () => {
    expect(comboFromEvent(ev('Backquote'), false)).toBe('Backquote');
    expect(comboFromEvent(ev('Digit1', { shift: true, alt: true }), false)).toBe(
      'Alt+Shift+Digit1',
    );
    expect(comboFromEvent(ev('KeyK', { ctrl: true, alt: true }), false)).toBe('Ctrl+Alt+KeyK');
  });
  it('ignores modifier-only presses', () => {
    expect(comboFromEvent(ev('ShiftLeft', { shift: true }), false)).toBeNull();
  });
  it('maps Cmd to Ctrl on Mac', () => {
    expect(comboFromEvent(ev('KeyZ', { meta: true }), true)).toBe('Ctrl+KeyZ');
    expect(comboFromEvent(ev('KeyZ', { ctrl: true }), true)).toBe('Meta+KeyZ');
  });
});

describe('normalizeCombo', () => {
  it('reorders modifiers', () => {
    expect(normalizeCombo('Shift+Alt+Digit1')).toBe('Alt+Shift+Digit1');
    expect(normalizeCombo('Backquote')).toBe('Backquote');
  });
});

describe('display', () => {
  it('names keys', () => {
    expect(keyDisplayName('Backquote')).toBe('`');
    expect(keyDisplayName('KeyK')).toBe('K');
    expect(keyDisplayName('Digit7')).toBe('7');
  });
  it('formats per platform', () => {
    expect(formatCombo('Alt+Shift+Digit1', false)).toBe('Alt+Shift+1');
    expect(formatCombo('Ctrl+Alt+KeyK', true)).toBe('⌘⌥K');
  });
});
