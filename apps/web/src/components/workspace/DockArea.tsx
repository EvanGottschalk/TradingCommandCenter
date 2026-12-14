'use client';

import { useEffect, useState } from 'react';
import {
  DockviewReact,
  type DockviewApi,
  type DockviewReadyEvent,
  type DockviewTheme,
} from 'dockview-react';
import { PANEL_CHROME, POPOUT_URL } from '@tcc/config/ui_config';
import { EMPTY_WORKSPACE_TEXT } from '@tcc/config/ui_text';
import { PANEL_COMPONENT } from '@/lib/workspace/dock';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { attachShortcutWindow } from '@/lib/shortcuts/handler';
import { themeColor } from '@/lib/theme-vars';
import { PanelFrame } from '../panels/PanelFrame';
import { PanelTab } from '../panels/PanelTab';

// dockview's dark theme supplies structure; .tcc-dock in globals.css recolors it from config/theme.ts.
const TCC_DOCK_THEME: DockviewTheme = {
  name: 'tcc',
  className: 'dockview-theme-dark',
  colorScheme: 'dark',
  gap: PANEL_CHROME.gap,
};

const COMPONENTS = { [PANEL_COMPONENT]: PanelFrame };

function EmptyWorkspace() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
      <div
        className="text-sm tracking-[0.15em] uppercase"
        style={{ color: themeColor('textMuted') }}
      >
        {EMPTY_WORKSPACE_TEXT.title}
      </div>
      <div className="text-xs" style={{ color: themeColor('textFaint') }}>
        {EMPTY_WORKSPACE_TEXT.body}
      </div>
    </div>
  );
}

export function DockArea() {
  const attachApi = useWorkspaceStore((s) => s.attachApi);
  const [api, setApi] = useState<DockviewApi | null>(null);

  // Attach on every mount, detach on unmount. (Re-runs safely under React StrictMode's
  // mount → unmount → mount in development; attachApi ignores re-attaching the same api.)
  useEffect(() => {
    if (!api) return;
    attachApi(api);
    // Shortcuts inside popped-out panel windows.
    const detachWindows: (() => void)[] = [];
    const popout = api.onDidAddPopoutGroup((pg) =>
      detachWindows.push(attachShortcutWindow(pg.window)),
    );
    return () => {
      popout.dispose();
      detachWindows.forEach((d) => d());
      attachApi(null);
    };
  }, [api, attachApi]);

  const onReady = (event: DockviewReadyEvent) => setApi(event.api);

  return (
    <div className="tcc-dock h-full w-full">
      <DockviewReact
        theme={TCC_DOCK_THEME}
        components={COMPONENTS}
        defaultTabComponent={PanelTab}
        watermarkComponent={EmptyWorkspace}
        popoutUrl={POPOUT_URL}
        onReady={onReady}
      />
    </div>
  );
}
