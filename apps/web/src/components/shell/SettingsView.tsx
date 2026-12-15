'use client';

import { useEffect, useState } from 'react';
import { WORKSPACE_SECTIONS } from '@tcc/config/navigation';
import { SETTINGS_TEXT } from '@tcc/config/ui_text';
import { useBindingLabel } from '@/lib/shortcuts/bindings';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';

export function SettingsView() {
  const setShortcutEditorOpen = useUiStore((s) => s.setShortcutEditorOpen);
  const setGroupEditor = useUiStore((s) => s.setGroupEditor);
  const editorKey = useBindingLabel('shortcutEditor');
  const init = useWorkspaceStore((s) => s.init);
  const resetAll = useWorkspaceStore((s) => s.resetAll);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    void init(WORKSPACE_SECTIONS[0]);
  }, [init]);

  return (
    <div className="flex-1 overflow-auto p-8">
      <h1
        className="mb-6 text-lg tracking-[0.2em] uppercase"
        style={{ color: themeColor('accent') }}
      >
        {SETTINGS_TEXT.title}
      </h1>

      <section className="mb-8 max-w-xl">
        <h2
          className="mb-2 text-xs tracking-[0.15em] uppercase"
          style={{ color: themeColor('textMuted') }}
        >
          {SETTINGS_TEXT.shortcutsHeading}
        </h2>
        <button
          type="button"
          className="tcc-button rounded px-3 py-1.5 text-xs"
          onClick={() => setShortcutEditorOpen(true)}
        >
          {SETTINGS_TEXT.openShortcutEditor}{' '}
          <span style={{ color: themeColor('textFaint') }}>{editorKey}</span>
        </button>
      </section>

      <section className="mb-8 max-w-xl">
        <h2
          className="mb-2 text-xs tracking-[0.15em] uppercase"
          style={{ color: themeColor('textMuted') }}
        >
          {SETTINGS_TEXT.groupsHeading}
        </h2>
        <p className="mb-2 text-xs" style={{ color: themeColor('textFaint') }}>
          {SETTINGS_TEXT.groupsBody}
        </p>
        <button
          type="button"
          className="tcc-button rounded px-3 py-1.5 text-xs"
          onClick={() => setGroupEditor('')}
        >
          {SETTINGS_TEXT.openGroupEditor}
        </button>
      </section>

      <section className="max-w-xl">
        <h2
          className="mb-2 text-xs tracking-[0.15em] uppercase"
          style={{ color: themeColor('textMuted') }}
        >
          {SETTINGS_TEXT.workspacesHeading}
        </h2>
        <button
          type="button"
          className="tcc-button rounded px-3 py-1.5 text-xs"
          style={{ color: themeColor('danger') }}
          onClick={() => {
            if (!confirming) {
              setConfirming(true);
              return;
            }
            resetAll();
            setConfirming(false);
            setDone(true);
          }}
          onBlur={() => setConfirming(false)}
        >
          {confirming ? SETTINGS_TEXT.resetAllConfirm : SETTINGS_TEXT.resetAllWorkspaces}
        </button>
        {done && (
          <span className="ml-3 text-xs" style={{ color: themeColor('textMuted') }}>
            {SETTINGS_TEXT.resetDone}
          </span>
        )}
      </section>
    </div>
  );
}
