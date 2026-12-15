'use client';

// Ctrl+K: send an asset/group to the active panel (and its link color), open a panel, or
// switch workspace.
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { QUICK_PICK_ASSETS } from '@tcc/config/assets';
import { useGroupStore, visibleGroups } from '@/lib/groups/store';
import { PANEL_TYPES, type PanelTypeId } from '@tcc/config/panels';
import { COMMAND_PALETTE } from '@tcc/config/ui_config';
import { COMMAND_PALETTE_TEXT } from '@tcc/config/ui_text';
import { openPanel } from '@/lib/workspace/dock';
import { setPanelSubject } from '@/lib/workspace/link-bus';
import { useWorkspaceStore, visibleWorkspaces } from '@/lib/workspace/store';
import { parseTypedSubject, subjectLabel } from '@/lib/workspace/subject';
import type { Subject } from '@/lib/workspace/types';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';

interface Result {
  key: string;
  section: string;
  label: string;
  run: () => void;
}

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  if (!open) return null;
  return createPortal(<PaletteBody onClose={() => setOpen(false)} />, document.body);
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const api = useWorkspaceStore((s) => s.api);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const switchTo = useWorkspaceStore((s) => s.switchTo);
  const groups = useGroupStore((s) => s.groups);
  const q = query.trim().toLowerCase();

  const results = useMemo<Result[]>(() => {
    const out: Result[] = [];
    const sendSubject = (s: Subject) => () => {
      const panel = api?.activePanel;
      if (api && panel) setPanelSubject(api, panel, s);
    };
    if (api?.activePanel) {
      const typed = parseTypedSubject(query);
      const assets = new Set<string>(
        QUICK_PICK_ASSETS.filter((a) => !q || a.toLowerCase().includes(q)),
      );
      if (typed?.kind === 'asset') assets.add(typed.symbol);
      if (q) {
        for (const symbol of assets) {
          out.push({
            key: `a:${symbol}`,
            section: COMMAND_PALETTE_TEXT.sectionAssets,
            label: `${COMMAND_PALETTE_TEXT.sendAsset} ${symbol}`,
            run: sendSubject({ kind: 'asset', symbol }),
          });
        }
        for (const g of visibleGroups(groups).filter((g) => g.name.toLowerCase().includes(q))) {
          const s: Subject = { kind: 'group', id: g.id };
          out.push({
            key: `g:${g.id}`,
            section: COMMAND_PALETTE_TEXT.sectionGroups,
            label: subjectLabel(s),
            run: sendSubject(s),
          });
        }
      }
    }
    for (const type of Object.keys(PANEL_TYPES) as PanelTypeId[]) {
      const title = PANEL_TYPES[type].title;
      if (q && !title.toLowerCase().includes(q)) continue;
      out.push({
        key: `p:${type}`,
        section: COMMAND_PALETTE_TEXT.sectionPanels,
        label: title,
        run: () => api && openPanel(api, type),
      });
    }
    for (const w of visibleWorkspaces(workspaces)) {
      if (q && !w.name.toLowerCase().includes(q)) continue;
      out.push({
        key: `w:${w.id}`,
        section: COMMAND_PALETTE_TEXT.sectionWorkspaces,
        label: w.name,
        run: () => switchTo(w.id),
      });
    }
    return out.slice(0, COMMAND_PALETTE.maxResults * 3);
  }, [api, workspaces, switchTo, q, query, groups]);

  const choose = (r: Result | undefined) => {
    if (!r) return;
    r.run();
    onClose();
  };
  const selected = Math.min(index, Math.max(0, results.length - 1));

  return (
    <div
      className="fixed inset-0 z-[3000] flex items-start justify-center pt-[14vh]"
      style={{ background: themeColor('overlay') }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="overflow-hidden rounded-lg border"
        style={{
          width: COMMAND_PALETTE.width,
          maxWidth: '94vw',
          background: themeColor('surfaceRaised'),
          borderColor: themeColor('borderStrong'),
          boxShadow: `0 24px 64px ${themeColor('shadow')}`,
        }}
      >
        <div
          className="flex items-center gap-2 border-b px-3"
          style={{ borderColor: themeColor('border') }}
        >
          <Icon name="search" size={14} style={{ color: themeColor('textMuted') }} />
          <input
            autoFocus
            value={query}
            placeholder={COMMAND_PALETTE_TEXT.placeholder}
            onChange={(e) => {
              setQuery(e.target.value);
              setIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setIndex((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter') choose(results[selected]);
            }}
            className="w-full bg-transparent py-3 text-sm outline-none"
            style={{ color: themeColor('text') }}
          />
        </div>
        <div className="max-h-[50vh] overflow-auto py-1 text-xs">
          {results.length === 0 && (
            <div className="px-3 py-3" style={{ color: themeColor('textFaint') }}>
              {COMMAND_PALETTE_TEXT.noResults}
            </div>
          )}
          {results.map((r, i) => (
            <div key={r.key}>
              {(i === 0 || results[i - 1]!.section !== r.section) && (
                <div
                  className="px-3 pt-2 pb-1 text-[10px] tracking-[0.15em] uppercase"
                  style={{ color: themeColor('textFaint') }}
                >
                  {r.section}
                </div>
              )}
              <button
                type="button"
                onMouseEnter={() => setIndex(i)}
                onClick={() => choose(r)}
                className="flex w-full px-3 py-1.5 text-left"
                style={{
                  background: i === selected ? themeColor('accentSoft') : 'transparent',
                  color: i === selected ? themeColor('text') : themeColor('textMuted'),
                }}
              >
                {r.label}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
