'use client';

// Ctrl+K: send an asset/group to the active panel (and its link color), open a panel, run an
// action, or switch workspace. Results are ranked (lib/palette/rank.ts: exact > prefix > word
// start > substring > subsequence) with the matched letters highlighted; sections are ordered by
// their best match. Assets come from the quick picks plus the full asset search. An empty query
// shows recently run items. Plans/6 §3.7.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { QUICK_PICK_ASSETS } from '@tcc/config/assets';
import { API_ROUTES } from '@tcc/config/api_routes';
import { NAV_SETTINGS } from '@tcc/config/navigation';
import { PANEL_TYPES, type PanelTypeId } from '@tcc/config/panels';
import { PERF_STRESS_WORKSPACE } from '@tcc/config/workspaces';
import { COMMAND_PALETTE } from '@tcc/config/ui_config';
import { COMMAND_PALETTE_TEXT as T } from '@tcc/config/ui_text';
import { useGroupStore, visibleGroups } from '@/lib/groups/store';
import { highlightParts, matchAny, type Range } from '@/lib/palette/rank';
import { effectiveBindings, isMac } from '@/lib/shortcuts/bindings';
import { runAction } from '@/lib/shortcuts/handler';
import { formatCombo } from '@/lib/shortcuts/keys';
import { openPanel, panelParams } from '@/lib/workspace/dock';
import { setPanelSubject } from '@/lib/workspace/link-bus';
import { usePrefsStore } from '@/lib/workspace/prefs';
import { localStore } from '@/lib/workspace/storage';
import { useWorkspaceStore, visibleWorkspaces } from '@/lib/workspace/store';
import { parseTypedSubject, subjectLabel } from '@/lib/workspace/subject';
import type { Subject } from '@/lib/workspace/types';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';

/** What a result does, in a form that can be saved as a recent item. */
type Target =
  | { kind: 'asset'; symbol: string; name?: string }
  | { kind: 'group'; id: string }
  | { kind: 'panel'; type: PanelTypeId }
  | { kind: 'action'; id: ActionId }
  | { kind: 'workspace'; id: string };

type ActionId =
  | 'settings'
  | 'shortcutEditor'
  | 'resetWorkspace'
  | 'maximizeActive'
  | 'toggleFullScreen'
  | 'undo'
  | 'redo'
  | 'forecast'
  | 'perf'
  | 'perfStress';

interface Candidate {
  key: string;
  section: string;
  target: Target;
  /** Shown before the highlighted text, unhighlighted (e.g. "Show"). */
  prefix?: string;
  text: string;
  /** Muted text after `text` (e.g. an asset's name); also searched. */
  detail?: string;
  hint?: string;
  /** Fixed score instead of matching (typed-ticker guesses). */
  fixedScore?: number;
}

interface Ranked extends Candidate {
  score: number;
  textRanges: Range[];
  detailRanges: Range[];
}

interface SearchHit {
  symbol: string;
  name: string;
}

const targetKey = (t: Target): string =>
  t.kind === 'asset'
    ? `a:${t.symbol}`
    : t.kind === 'group'
      ? `g:${t.id}`
      : t.kind === 'panel'
        ? `p:${t.type}`
        : t.kind === 'action'
          ? `x:${t.id}`
          : `w:${t.id}`;

/** Shortcut action ids whose current binding is shown as a hint. */
const ACTION_SHORTCUT: Partial<Record<ActionId, string>> = {
  shortcutEditor: 'shortcutEditor',
  resetWorkspace: 'resetWorkspace',
  maximizeActive: 'maximizeActive',
  toggleFullScreen: 'toggleFullScreen',
  undo: 'undo',
  redo: 'redo',
};

export function CommandPalette() {
  const open = useUiStore((s) => s.paletteOpen);
  const setOpen = useUiStore((s) => s.setPaletteOpen);
  if (!open) return null;
  return createPortal(<PaletteBody onClose={() => setOpen(false)} />, document.body);
}

/** Full asset search for the query (debounced; the latest query wins). */
function useAssetSearch(q: string): { q: string; hits: SearchHit[] } | null {
  const [state, setState] = useState<{ q: string; hits: SearchHit[] } | null>(null);
  useEffect(() => {
    if (!q) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${API_ROUTES.assetSearch}?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((r) => (r.ok ? (r.json() as Promise<{ results: SearchHit[] }>) : { results: [] }))
        .then((body) => setState({ q, hits: body.results ?? [] }))
        .catch(() => {});
    }, COMMAND_PALETTE.searchDebounceMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q]);
  return state;
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [recent] = useState<Target[]>(() => localStore.getPaletteRecent<Target>() ?? []);
  const api = useWorkspaceStore((s) => s.api);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const groups = useGroupStore((s) => s.groups);
  const overrides = usePrefsStore((s) => s.shortcutOverrides);
  const q = query.trim().toLowerCase();
  const search = useAssetSearch(q);
  const hits = search && search.q === q ? search.hits : null;
  const activePanel = api?.activePanel;
  const activeSubject = activePanel ? panelParams(activePanel)?.subject : null;
  const activeAsset = activeSubject?.kind === 'asset' ? activeSubject.symbol : null;

  const candidates = useMemo<Candidate[]>(() => {
    const bindings = effectiveBindings(overrides);
    const hintFor = (id: ActionId) => {
      const combo = ACTION_SHORTCUT[id] && bindings[ACTION_SHORTCUT[id]!];
      return combo ? formatCombo(combo, isMac()) : undefined;
    };
    const out: Candidate[] = [];

    if (activePanel) {
      const assets = new Map<string, string | undefined>();
      for (const a of QUICK_PICK_ASSETS) assets.set(a, undefined);
      for (const h of hits ?? []) assets.set(h.symbol, h.name);
      for (const [symbol, name] of assets) {
        out.push({
          key: `a:${symbol}`,
          section: T.sectionAssets,
          target: { kind: 'asset', symbol, name },
          prefix: T.sendAsset,
          text: symbol,
          detail: name,
        });
      }
      const typed = parseTypedSubject(query);
      if (typed?.kind === 'asset' && !assets.has(typed.symbol)) {
        out.push({
          key: `a:${typed.symbol}`,
          section: T.sectionAssets,
          target: { kind: 'asset', symbol: typed.symbol },
          prefix: T.sendAsset,
          text: typed.symbol,
          fixedScore: COMMAND_PALETTE.typedGuessScore,
        });
      }
      for (const g of visibleGroups(groups)) {
        out.push({
          key: `g:${g.id}`,
          section: T.sectionGroups,
          target: { kind: 'group', id: g.id },
          text: subjectLabel({ kind: 'group', id: g.id }),
        });
      }
    }

    for (const type of Object.keys(PANEL_TYPES) as PanelTypeId[]) {
      out.push({
        key: `p:${type}`,
        section: T.sectionPanels,
        target: { kind: 'panel', type },
        text: PANEL_TYPES[type].title,
      });
    }

    const actions: [ActionId, string][] = [
      ['settings', T.actionSettings],
      ['shortcutEditor', T.actionShortcuts],
      ['resetWorkspace', T.actionReset],
      ['maximizeActive', T.actionMaximize],
      ['toggleFullScreen', T.actionFullScreen],
      ['undo', T.actionUndo],
      ['redo', T.actionRedo],
      ['perf', T.perfToggle],
      ['perfStress', T.perfStress],
    ];
    if (activeAsset) actions.unshift(['forecast', T.actionForecast(activeAsset)]);
    for (const [id, label] of actions) {
      out.push({
        key: `x:${id}`,
        section: T.sectionActions,
        target: { kind: 'action', id },
        text: label,
        hint: hintFor(id),
      });
    }

    for (const w of visibleWorkspaces(workspaces)) {
      out.push({
        key: `w:${w.id}`,
        section: T.sectionWorkspaces,
        target: { kind: 'workspace', id: w.id },
        text: w.name,
      });
    }
    return out;
  }, [activePanel, activeAsset, hits, query, groups, workspaces, overrides]);

  const results = useMemo<Ranked[]>(() => {
    if (!q) {
      // Empty query: recent items first, then panels, actions and workspaces.
      const byKey = new Map(candidates.map((c) => [c.key, c]));
      const recentRows = recent
        .map((t) => byKey.get(targetKey(t)))
        .filter((c): c is Candidate => !!c)
        .map((c) => ({ ...c, section: T.sectionRecent }));
      const rest = candidates.filter(
        (c) => c.section !== T.sectionAssets && c.section !== T.sectionGroups,
      );
      return [...recentRows, ...rest]
        .slice(0, COMMAND_PALETTE.maxResults * 3)
        .map((c) => ({ ...c, score: 0, textRanges: [], detailRanges: [] }));
    }
    const ranked: Ranked[] = [];
    for (const c of candidates) {
      if (c.fixedScore !== undefined) {
        ranked.push({ ...c, score: c.fixedScore, textRanges: [], detailRanges: [] });
        continue;
      }
      const m = matchAny(q, c.detail ? [c.text, c.detail] : [c.text]);
      if (!m) continue;
      ranked.push({
        ...c,
        score: m.score,
        textRanges: m.index === 0 ? m.ranges : [],
        detailRanges: m.index === 1 ? m.ranges : [],
      });
    }
    // Group by section; sections ordered by their best score, items by score within.
    const sections = new Map<string, Ranked[]>();
    for (const r of ranked.sort((a, b) => b.score - a.score)) {
      const list = sections.get(r.section) ?? [];
      if (list.length < COMMAND_PALETTE.perSection) list.push(r);
      sections.set(r.section, list);
    }
    return [...sections.values()].flat().slice(0, COMMAND_PALETTE.maxResults * 2);
  }, [q, candidates, recent]);

  const runTarget = useCallback(
    (t: Target) => {
      const ui = useUiStore.getState();
      const ws = useWorkspaceStore.getState();
      const dock = ws.api;
      const panel = dock?.activePanel;
      const send = (s: Subject) => dock && panel && setPanelSubject(dock, panel, s);
      switch (t.kind) {
        case 'asset':
          return send({ kind: 'asset', symbol: t.symbol });
        case 'group':
          return send({ kind: 'group', id: t.id });
        case 'panel':
          return dock && openPanel(dock, t.type);
        case 'workspace':
          return ws.switchTo(t.id);
      }
      switch (t.id) {
        case 'settings':
          router.push(NAV_SETTINGS.href);
          return;
        case 'forecast': {
          const p = panel && panelParams(panel);
          if (dock && p)
            openPanel(dock, 'forecast', { subject: p.subject, linkColor: p.linkColor });
          return;
        }
        case 'perf':
          return ui.setPerfOpen(!ui.perfOpen);
        case 'perfStress':
          ws.createFromRecipe(PERF_STRESS_WORKSPACE);
          return ui.setPerfOpen(true);
        default:
          runAction(t.id);
      }
    },
    [router],
  );

  const choose = (r: Ranked | undefined) => {
    if (!r) return;
    const key = targetKey(r.target);
    localStore.setPaletteRecent(
      [r.target, ...recent.filter((t) => targetKey(t) !== key)].slice(
        0,
        COMMAND_PALETTE.recentCount,
      ),
    );
    onClose(); // close first: some actions (shortcut editor) open their own modal
    runTarget(r.target);
  };
  const selected = Math.min(index, Math.max(0, results.length - 1));
  const searching = !!q && !!activePanel && hits === null;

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
            placeholder={T.placeholder}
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
        <div className="max-h-[50vh] overflow-auto py-1 text-xs" role="listbox">
          {results.length === 0 && (
            <div className="px-3 py-3" style={{ color: themeColor('textFaint') }}>
              {searching ? T.searching : T.noResults}
            </div>
          )}
          {results.map((r, i) => (
            <div key={`${r.section}|${r.key}`}>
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
                role="option"
                aria-selected={i === selected}
                onMouseEnter={() => setIndex(i)}
                onClick={() => choose(r)}
                className="flex w-full items-baseline gap-1 px-3 py-1.5 text-left"
                style={{
                  background: i === selected ? themeColor('accentSoft') : 'transparent',
                  color: i === selected ? themeColor('text') : themeColor('textMuted'),
                }}
              >
                {r.prefix && <span>{r.prefix}</span>}
                <Highlighted text={r.text} ranges={r.textRanges} />
                {r.detail && (
                  <span className="truncate" style={{ color: themeColor('textFaint') }}>
                    <Highlighted text={r.detail} ranges={r.detailRanges} />
                  </span>
                )}
                {r.hint && (
                  <kbd
                    className="ml-auto shrink-0 rounded border px-1 text-[10px]"
                    style={{ borderColor: themeColor('border'), color: themeColor('textFaint') }}
                  >
                    {r.hint}
                  </kbd>
                )}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Highlighted({ text, ranges }: { text: string; ranges: Range[] }) {
  if (!ranges.length) return <span>{text}</span>;
  return (
    <span>
      {highlightParts(text, ranges).map((p, i) =>
        p.hit ? (
          <mark
            key={i}
            className="bg-transparent font-semibold"
            style={{ color: themeColor('accent') }}
          >
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </span>
  );
}
