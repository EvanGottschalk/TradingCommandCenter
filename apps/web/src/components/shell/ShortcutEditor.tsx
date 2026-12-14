'use client';

// Keyboard Shortcuts editor (Ctrl+Alt+K, as in Premiere Pro).
import { useState } from 'react';
import {
  BROWSER_RESERVED_COMBOS,
  SHORTCUT_ACTIONS,
  SHORTCUT_CATEGORIES,
  type ShortcutCategory,
} from '@tcc/config/shortcuts';
import { DIALOGS } from '@tcc/config/ui_config';
import { SHORTCUT_EDITOR_TEXT } from '@tcc/config/ui_text';
import { effectiveBindings, isMac } from '@/lib/shortcuts/bindings';
import { comboFromEvent, formatCombo, normalizeCombo } from '@/lib/shortcuts/keys';
import { usePrefsStore } from '@/lib/workspace/prefs';
import { useUiStore } from '@/lib/ui-store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { Dialog } from '../ui/Dialog';

const RESERVED = new Set<string>(BROWSER_RESERVED_COMBOS);

export function ShortcutEditor() {
  const open = useUiStore((s) => s.shortcutEditorOpen);
  const setOpen = useUiStore((s) => s.setShortcutEditorOpen);
  const overrides = usePrefsStore((s) => s.shortcutOverrides);
  const { setShortcut, resetShortcuts } = usePrefsStore.getState();
  const [recording, setRecording] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null);
  const [filter, setFilter] = useState('');
  const bindings = effectiveBindings(overrides);
  const mac = isMac();
  const f = filter.trim().toLowerCase();

  const onRecordKey = (actionId: string, e: React.KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'Escape') {
      setRecording(null);
      return;
    }
    const combo = comboFromEvent(e.nativeEvent, mac);
    if (!combo) return;
    if (RESERVED.has(combo)) {
      setMessage({ id: actionId, text: SHORTCUT_EDITOR_TEXT.reserved });
      return;
    }
    const clash = Object.entries(bindings).find(([id, c]) => c === combo && id !== actionId);
    if (clash) {
      // Premiere behavior: the key moves to the new action; the old one becomes unassigned.
      setShortcut(clash[0], '');
      setMessage({
        id: actionId,
        text: `${SHORTCUT_EDITOR_TEXT.conflict} “${SHORTCUT_ACTIONS[clash[0]]!.label}” → ${SHORTCUT_EDITOR_TEXT.unassigned}`,
      });
    } else {
      setMessage(null);
    }
    const defaultCombo = normalizeCombo(SHORTCUT_ACTIONS[actionId]!.keys[0] ?? '');
    setShortcut(actionId, combo === defaultCombo ? null : combo);
    setRecording(null);
  };

  const categories = Object.keys(SHORTCUT_CATEGORIES) as ShortcutCategory[];

  return (
    <Dialog
      open={open}
      onClose={() => {
        setRecording(null);
        setOpen(false);
      }}
      title={SHORTCUT_EDITOR_TEXT.title}
      width={DIALOGS.wideWidth}
      closeLabel={SHORTCUT_EDITOR_TEXT.close}
    >
      <div className="mb-3 flex items-center gap-3">
        <p className="flex-1 text-xs" style={{ color: themeColor('textMuted') }}>
          {SHORTCUT_EDITOR_TEXT.subtitle}
        </p>
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={SHORTCUT_EDITOR_TEXT.search}
          className="tcc-input w-48 rounded px-2 py-1 text-xs"
        />
        <button
          type="button"
          className="tcc-button rounded px-2 py-1 text-xs"
          onClick={resetShortcuts}
        >
          {SHORTCUT_EDITOR_TEXT.resetAll}
        </button>
      </div>
      {categories.map((cat) => {
        const actions = Object.entries(SHORTCUT_ACTIONS).filter(
          ([, a]) => a.category === cat && (!f || a.label.toLowerCase().includes(f)),
        );
        if (actions.length === 0) return null;
        return (
          <section key={cat} className="mb-4">
            <h3
              className="mb-1 text-[10px] tracking-[0.15em] uppercase"
              style={{ color: themeColor('textFaint') }}
            >
              {SHORTCUT_CATEGORIES[cat]}
            </h3>
            <ul>
              {actions.map(([id, action]) => {
                const combo = bindings[id] ?? '';
                const isOverridden = overrides[id] !== undefined;
                return (
                  <li
                    key={id}
                    className="flex items-center gap-3 border-b py-1.5 text-xs"
                    style={{ borderColor: themeColor('border') }}
                  >
                    <div className="flex-1">
                      <div>{action.label}</div>
                      {action.premiere && (
                        <div className="text-[10px]" style={{ color: themeColor('textFaint') }}>
                          {SHORTCUT_EDITOR_TEXT.premiereLabel} {action.premiere}
                        </div>
                      )}
                      {message?.id === id && (
                        <div className="text-[10px]" style={{ color: themeColor('warning') }}>
                          {message.text}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      data-tcc-capture-keys
                      onClick={() => setRecording(recording === id ? null : id)}
                      onKeyDown={(e) => recording === id && onRecordKey(id, e)}
                      onBlur={() => recording === id && setRecording(null)}
                      className="tcc-chip min-w-28 rounded px-2 py-1 text-center"
                      style={{
                        fontFamily: themeFont('data'),
                        borderColor: recording === id ? themeColor('accent') : undefined,
                        color: isOverridden ? themeColor('accent') : undefined,
                      }}
                    >
                      {recording === id
                        ? SHORTCUT_EDITOR_TEXT.record
                        : combo
                          ? formatCombo(combo, mac)
                          : SHORTCUT_EDITOR_TEXT.unassigned}
                    </button>
                    <button
                      type="button"
                      disabled={!isOverridden}
                      onClick={() => setShortcut(id, null)}
                      className="tcc-button rounded px-2 py-1 disabled:opacity-30"
                    >
                      {SHORTCUT_EDITOR_TEXT.reset}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </Dialog>
  );
}
