'use client';

import { useMemo, useState, type RefObject } from 'react';
import { QUICK_PICK_ASSETS } from '@tcc/config/assets';
import { useGroupStore, visibleGroups } from '@/lib/groups/store';
import { PANEL_TYPES, type PanelTypeId, type SubjectKind } from '@tcc/config/panels';
import { PANEL_CHROME_TEXT } from '@tcc/config/ui_text';
import { MENUS } from '@tcc/config/ui_config';
import { useAssetSearch } from '@/lib/market/search';
import { parseTypedSubject, sameSubject } from '@/lib/workspace/subject';
import type { Subject } from '@/lib/workspace/types';
import { themeColor } from '@/lib/theme-vars';
import { MenuHeading, MenuItem, Popover } from '../ui/Popover';

export function SubjectPicker({
  anchorRef,
  open,
  onClose,
  type,
  current,
  onPick,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  type: PanelTypeId;
  current: Subject;
  onPick: (s: Subject) => void;
}) {
  const [query, setQuery] = useState('');
  const kinds = PANEL_TYPES[type].subjectKinds as readonly SubjectKind[];
  const q = query.trim().toLowerCase();

  const allGroups = useGroupStore((s) => s.groups);
  const groups = useMemo(
    () =>
      kinds.includes('group')
        ? visibleGroups(allGroups).filter(
            (g) => !q || g.name.toLowerCase().includes(q) || g.id.includes(q),
          )
        : [],
    [kinds, q, allGroups],
  );
  const search = useAssetSearch(query, open && kinds.includes('asset'));
  // Quick picks matching the query, then provider search results (with names), de-duplicated.
  const assets = useMemo(() => {
    if (!kinds.includes('asset')) return [];
    const quick: { symbol: string; name?: string }[] = QUICK_PICK_ASSETS.filter(
      (s) => !q || s.toLowerCase().includes(q),
    ).map((symbol) => ({ symbol }));
    const names = new Map(search.results.map((r) => [r.symbol, r.name]));
    const seen = new Set(quick.map((a) => a.symbol));
    const extra = search.results.filter((r) => !seen.has(r.symbol));
    return [...quick.map((a) => ({ ...a, name: names.get(a.symbol) })), ...extra];
  }, [kinds, q, search.results]);
  const typed = parseTypedSubject(query);
  const typedAsset =
    typed?.kind === 'asset' &&
    kinds.includes('asset') &&
    !assets.some((a) => a.symbol === typed.symbol)
      ? typed
      : null;

  const pick = (s: Subject) => {
    onPick(s);
    setQuery('');
    onClose();
  };

  return (
    <Popover anchorRef={anchorRef} open={open} onClose={onClose} width={MENUS.wideWidth}>
      <div className="px-2 pb-1">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const s =
                typedAsset ?? (groups[0] ? { kind: 'group' as const, id: groups[0].id } : null);
              if (s) pick(s);
            }
          }}
          placeholder={PANEL_CHROME_TEXT.pickerSearch}
          className="tcc-input w-full rounded px-2 py-1.5 text-xs"
        />
      </div>
      {typedAsset && (
        <MenuItem
          label={`${PANEL_CHROME_TEXT.pickerUseTyped} ${typedAsset.symbol}`}
          onSelect={() => pick(typedAsset)}
        />
      )}
      {kinds.includes('market') && !q && (
        <MenuItem
          label={PANEL_CHROME_TEXT.pickerMarket}
          checked={current.kind === 'market'}
          onSelect={() => pick({ kind: 'market' })}
        />
      )}
      {assets.length > 0 && <MenuHeading>{PANEL_CHROME_TEXT.pickerAssets}</MenuHeading>}
      {assets.map(({ symbol, name }) => {
        const s: Subject = { kind: 'asset', symbol };
        return (
          <MenuItem
            key={symbol}
            label={symbol}
            hint={name}
            checked={sameSubject(current, s)}
            onSelect={() => pick(s)}
          />
        );
      })}
      {search.pending && (
        <div className="px-3 py-1" style={{ color: themeColor('textFaint') }}>
          {PANEL_CHROME_TEXT.pickerSearching}
        </div>
      )}
      {groups.length > 0 && <MenuHeading>{PANEL_CHROME_TEXT.pickerGroups}</MenuHeading>}
      {groups.map((g) => {
        const s: Subject = { kind: 'group', id: g.id };
        return (
          <MenuItem
            key={g.id}
            label={g.name}
            checked={sameSubject(current, s)}
            onSelect={() => pick(s)}
          />
        );
      })}
      {!typedAsset && assets.length === 0 && groups.length === 0 && (
        <div className="px-3 py-2" style={{ color: themeColor('textFaint') }}>
          —
        </div>
      )}
    </Popover>
  );
}
