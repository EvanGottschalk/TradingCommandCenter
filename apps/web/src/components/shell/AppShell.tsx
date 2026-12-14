'use client';

import { useEffect, type ReactNode } from 'react';
import { attachShortcutWindow } from '@/lib/shortcuts/handler';
import { usePrefsStore } from '@/lib/workspace/prefs';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';
import { CommandPalette } from './CommandPalette';
import { LeftRail } from './LeftRail';
import { ShortcutEditor } from './ShortcutEditor';

function Toast() {
  const toast = useUiStore((s) => s.toast);
  if (!toast) return null;
  return (
    <div
      role="status"
      className="fixed bottom-4 left-1/2 z-[4000] -translate-x-1/2 rounded-md border px-4 py-2 text-xs"
      style={{
        background: themeColor('surfaceRaised'),
        borderColor: themeColor('warning'),
        color: themeColor('text'),
        boxShadow: `0 12px 32px ${themeColor('shadow')}`,
      }}
    >
      {toast}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  useEffect(() => {
    void usePrefsStore.getState().load();
    return attachShortcutWindow(window);
  }, []);

  return (
    <div className="flex h-screen w-screen overflow-hidden">
      <LeftRail />
      <main className="flex min-w-0 flex-1">{children}</main>
      <CommandPalette />
      <ShortcutEditor />
      <Toast />
    </div>
  );
}
