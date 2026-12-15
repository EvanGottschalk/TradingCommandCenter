'use client';

// Group editor (Window → Group Heatmap "Edit groups…", Settings): rename built-in groups or change
// their members (restorable), hide groups, and create/delete custom groups. Saved in the database;
// the worker recomputes scores right after a change.
import { useState } from 'react';
import { GROUP_LIMITS } from '@tcc/config/assets';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { DIALOGS } from '@tcc/config/ui_config';
import { GROUP_EDITOR_TEXT as T } from '@tcc/config/ui_text';
import {
  createGroup,
  removeGroup,
  updateGroup,
  useGroupStore,
  type Group,
} from '@/lib/groups/store';
import { useAssetSearch } from '@/lib/market/search';
import { refreshScores } from '@/lib/scores/store';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { useUiStore } from '@/lib/ui-store';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';

interface Draft {
  name: string;
  symbols: string[];
  hidden: boolean;
}

const toDraft = (g: Group): Draft => ({ name: g.name, symbols: [...g.symbols], hidden: g.hidden });

export function GroupEditor() {
  const target = useUiStore((s) => s.groupEditor);
  const close = useUiStore((s) => s.setGroupEditor);
  const groups = useGroupStore((s) => s.groups);
  const persisted = useGroupStore((s) => s.persisted);
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const search = useAssetSearch(adding, target !== null && adding.length > 0);

  const open = target !== null;
  // Reset the form when the dialog opens or its target changes (not on every group reload).
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  if (target !== openedFor) {
    setOpenedFor(target);
    if (target !== null) {
      const g = groups.find((x) => x.id === target) ?? null;
      setSelected(g?.id ?? null);
      setDraft(g ? toDraft(g) : null);
      setError(null);
      setConfirmDelete(false);
    }
  }

  const group = groups.find((g) => g.id === selected) ?? null;
  const select = (g: Group) => {
    setSelected(g.id);
    setDraft(toDraft(g));
    setAdding('');
    setError(null);
    setConfirmDelete(false);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      refreshScores();
    } catch {
      setError(T.saveFailed);
    } finally {
      setBusy(false);
    }
  };

  const addSymbol = (raw: string) => {
    const symbol = raw.trim().toUpperCase();
    if (!draft || !ASSET_SYMBOL_PATTERN.test(symbol) || draft.symbols.includes(symbol)) return;
    if (draft.symbols.length >= GROUP_LIMITS.maxMembers) return;
    setDraft({ ...draft, symbols: [...draft.symbols, symbol] });
    setAdding('');
  };

  const save = () =>
    run(async () => {
      if (!draft) return;
      if (selected) await updateGroup(selected, draft);
      else {
        const id = await createGroup(draft);
        setSelected(id);
      }
    });

  const builtIns = groups.filter((g) => g.builtIn);
  const custom = groups.filter((g) => !g.builtIn);

  return (
    <Dialog
      open={open}
      onClose={() => close(null)}
      title={T.title}
      width={DIALOGS.wideWidth}
      closeLabel={T.close}
    >
      {!persisted && (
        <p className="mb-3 text-xs" style={{ color: themeColor('warning') }}>
          {T.noDatabase}
        </p>
      )}
      <div className="flex gap-4 text-xs" style={{ fontFamily: themeFont('data') }}>
        <div
          className="flex w-56 shrink-0 flex-col gap-0.5 overflow-y-auto"
          style={{ maxHeight: '56vh' }}
        >
          <button
            type="button"
            className="tcc-button mb-2 rounded px-2 py-1"
            disabled={!persisted}
            onClick={() => {
              setSelected(null);
              setDraft({ name: T.newGroupName, symbols: [], hidden: false });
              setConfirmDelete(false);
            }}
          >
            {T.newGroup}
          </button>
          {[
            [T.builtIn, builtIns],
            [T.custom, custom],
          ].map(([title, list]) =>
            (list as Group[]).length ? (
              <div key={title as string}>
                <div
                  className="mt-2 mb-1 text-[10px] tracking-[0.12em] uppercase"
                  style={{ color: themeColor('textFaint') }}
                >
                  {title as string}
                </div>
                {(list as Group[]).map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => select(g)}
                    className="flex w-full items-center gap-1 truncate rounded px-2 py-1 text-left"
                    style={{
                      background: g.id === selected ? themeColor('accentSoft') : 'transparent',
                      color: g.hidden ? themeColor('textFaint') : themeColor('text'),
                    }}
                  >
                    <span className="truncate">{g.name}</span>
                    {g.edited && (
                      <span style={{ color: themeColor('textFaint') }}>· {T.edited}</span>
                    )}
                  </button>
                ))}
              </div>
            ) : null,
          )}
        </div>

        <div className="min-w-0 flex-1">
          {!draft ? (
            <p style={{ color: themeColor('textMuted') }}>{T.empty}</p>
          ) : (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span style={{ color: themeColor('textMuted') }}>{T.name}</span>
                <input
                  className="tcc-input rounded px-2 py-1"
                  value={draft.name}
                  maxLength={GROUP_LIMITS.nameMaxLength}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              <div className="flex flex-col gap-1">
                <span style={{ color: themeColor('textMuted') }}>
                  {T.members} ({draft.symbols.length}) · {T.maxMembers(GROUP_LIMITS.maxMembers)}
                </span>
                <div className="flex flex-wrap gap-1">
                  {draft.symbols.map((s) => (
                    <span
                      key={s}
                      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5"
                      style={{ borderColor: themeColor('border'), color: themeColor('text') }}
                    >
                      {s}
                      <button
                        type="button"
                        aria-label={s}
                        onClick={() =>
                          setDraft({ ...draft, symbols: draft.symbols.filter((x) => x !== s) })
                        }
                        style={{ color: themeColor('textFaint') }}
                      >
                        <Icon name="close" size={10} />
                      </button>
                    </span>
                  ))}
                </div>
                <input
                  className="tcc-input mt-1 rounded px-2 py-1"
                  placeholder={T.addMember}
                  value={adding}
                  onChange={(e) => setAdding(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addSymbol(adding);
                    }
                  }}
                />
                {adding && search.results.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {search.results.slice(0, 8).map((r) => (
                      <button
                        key={`${r.symbol}-${r.assetClass}`}
                        type="button"
                        className="tcc-button rounded px-1.5 py-0.5"
                        title={r.name}
                        onClick={() => addSymbol(r.symbol)}
                      >
                        {r.symbol}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2" style={{ color: themeColor('textMuted') }}>
                <input
                  type="checkbox"
                  checked={draft.hidden}
                  onChange={(e) => setDraft({ ...draft, hidden: e.target.checked })}
                />
                {T.hidden}
              </label>
              {error && <p style={{ color: themeColor('danger') }}>{error}</p>}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="tcc-button-primary rounded px-3 py-1"
                  disabled={!persisted || busy || !draft.name.trim()}
                  onClick={() => void save()}
                >
                  {busy ? T.saving : T.save}
                </button>
                {group?.builtIn && group.edited && (
                  <button
                    type="button"
                    className="tcc-button rounded px-3 py-1"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await removeGroup(group.id);
                        const fresh = useGroupStore
                          .getState()
                          .groups.find((g) => g.id === group.id);
                        if (fresh) setDraft(toDraft(fresh));
                      })
                    }
                  >
                    {T.reset}
                  </button>
                )}
                {group && !group.builtIn && (
                  <button
                    type="button"
                    className="tcc-button rounded px-3 py-1"
                    disabled={busy}
                    style={{ color: themeColor('danger') }}
                    onClick={() => {
                      if (!confirmDelete) return setConfirmDelete(true);
                      void run(async () => {
                        await removeGroup(group.id);
                        setSelected(null);
                        setDraft(null);
                        setConfirmDelete(false);
                      });
                    }}
                  >
                    {confirmDelete ? T.confirmDelete : T.delete}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
