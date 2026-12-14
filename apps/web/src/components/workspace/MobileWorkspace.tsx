'use client';

// Low-priority mobile fallback: one panel at a time from the current workspace; no docking.
import { useMemo, useState } from 'react';
import { PANEL_TYPES } from '@tcc/config/panels';
import { MOBILE_TEXT } from '@tcc/config/ui_text';
import { BUILT_IN_WORKSPACES } from '@tcc/config/workspaces';
import { panelsFromLayout, type LayoutPanel } from '@/lib/workspace/layout';
import { localStore } from '@/lib/workspace/storage';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { makePanelParams, subjectLabel } from '@/lib/workspace/subject';
import { themeColor } from '@/lib/theme-vars';
import { PanelBody } from '../panels/registry';

export function MobileWorkspace() {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const currentId = useWorkspaceStore((s) => s.currentId);
  const ws = workspaces.find((w) => w.id === currentId);

  const panels: LayoutPanel[] = useMemo(() => {
    if (!ws) return [];
    const layout = localStore.getLive(ws.id) ?? ws.savedLayout;
    if (layout) return panelsFromLayout(layout);
    const recipe = BUILT_IN_WORKSPACES.find((r) => r.key === ws.builtInKey);
    return (recipe?.panels ?? []).map((p) => ({
      id: p.ref,
      title: PANEL_TYPES[p.type].title,
      params: makePanelParams(p.type, {
        subject: p.subject,
        timeframe: p.timeframe,
        linkColor: p.link ?? null,
      }),
    }));
  }, [ws]);

  const [selected, setSelected] = useState(0);
  const panel = panels[Math.min(selected, panels.length - 1)];

  return (
    <div className="flex h-full flex-col">
      <div
        className="flex items-center gap-2 border-b px-2 py-1.5"
        style={{ borderColor: themeColor('border') }}
      >
        <label className="text-xs" style={{ color: themeColor('textMuted') }}>
          {MOBILE_TEXT.choosePanel}
        </label>
        <select
          value={Math.min(selected, panels.length - 1)}
          onChange={(e) => setSelected(Number(e.target.value))}
          className="tcc-input flex-1 rounded px-2 py-1 text-xs"
        >
          {panels.map((p, i) => (
            <option key={p.id} value={i}>
              {PANEL_TYPES[p.params.type].title}
              {PANEL_TYPES[p.params.type].subjectChip ? ` · ${subjectLabel(p.params.subject)}` : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="min-h-0 flex-1 overflow-auto" style={{ background: themeColor('surface') }}>
        {panel && <PanelBody panelId={panel.id} params={panel.params} />}
      </div>
      <div className="px-2 py-1 text-center text-[10px]" style={{ color: themeColor('textFaint') }}>
        {MOBILE_TEXT.desktopHint}
      </div>
    </div>
  );
}
