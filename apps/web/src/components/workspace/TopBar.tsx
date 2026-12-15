'use client';

import { useRef, useState } from 'react';
import { PANEL_GROUPS, PANEL_TYPES, type PanelGroupId, type PanelTypeId } from '@tcc/config/panels';
import { WORKSPACE_SHORTCUT_COUNT } from '@tcc/config/workspaces';
import { MENUS, SHELL } from '@tcc/config/ui_config';
import { TOP_BAR, WINDOW_MENU, WORKSPACE_MENU } from '@tcc/config/ui_text';
import { openPanel, panelParams } from '@/lib/workspace/dock';
import { useWorkspaceStore, visibleWorkspaces } from '@/lib/workspace/store';
import { useBindingLabel } from '@/lib/shortcuts/bindings';
import { useUiStore } from '@/lib/ui-store';
import { themeColor } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';
import { MenuHeading, MenuItem, MenuSeparator, Popover } from '../ui/Popover';
import { EditWorkspacesDialog, SaveAsDialog } from './WorkspaceDialogs';

function WorkspaceMenuItem({
  id,
  name,
  index,
  checked,
}: {
  id: string;
  name: string;
  index: number;
  checked: boolean;
}) {
  const label = useBindingLabel(`workspace${index + 1}`);
  const switchTo = useWorkspaceStore((s) => s.switchTo);
  return (
    <MenuItem
      label={name}
      checked={checked}
      hint={index < WORKSPACE_SHORTCUT_COUNT ? label : undefined}
      onSelect={() => switchTo(id)}
    />
  );
}

function WorkspaceMenu() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<null | 'saveAs' | 'edit'>(null);
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const currentId = useWorkspaceStore((s) => s.currentId);
  const modified = useWorkspaceStore((s) => s.modified);
  const { saveCurrent, resetToSaved, resetToFactory } = useWorkspaceStore.getState();
  const resetKey = useBindingLabel('resetWorkspace');
  const current = workspaces.find((w) => w.id === currentId);
  const close = () => setOpen(false);
  const run = (fn: () => void) => () => {
    fn();
    close();
  };

  return (
    <>
      <button
        ref={ref}
        type="button"
        onClick={() => setOpen(!open)}
        className="tcc-chip flex items-center gap-2 rounded px-2 py-1 text-xs"
      >
        <span style={{ color: themeColor('textFaint') }}>{TOP_BAR.workspaceLabel}</span>
        <span className="font-semibold">{current?.name ?? '…'}</span>
        {modified && (
          <span title={TOP_BAR.modifiedHint} style={{ color: themeColor('accent') }}>
            •
          </span>
        )}
        <Icon name="chevronDown" size={12} />
      </button>
      <Popover anchorRef={ref} open={open} onClose={close} width={MENUS.wideWidth}>
        <div onClick={close}>
          {visibleWorkspaces(workspaces).map((w, i) => (
            <WorkspaceMenuItem
              key={w.id}
              id={w.id}
              name={w.name}
              index={i}
              checked={w.id === currentId}
            />
          ))}
        </div>
        <MenuSeparator />
        <MenuItem
          label={WORKSPACE_MENU.saveChanges}
          disabled={!modified}
          onSelect={run(saveCurrent)}
        />
        <MenuItem label={WORKSPACE_MENU.saveAsNew} onSelect={run(() => setDialog('saveAs'))} />
        <MenuItem
          label={WORKSPACE_MENU.resetToSaved}
          hint={resetKey}
          onSelect={run(resetToSaved)}
        />
        {current?.builtInKey && (
          <MenuItem label={WORKSPACE_MENU.resetToFactory} onSelect={run(resetToFactory)} />
        )}
        <MenuSeparator />
        <MenuItem label={WORKSPACE_MENU.editWorkspaces} onSelect={run(() => setDialog('edit'))} />
      </Popover>
      <SaveAsDialog open={dialog === 'saveAs'} onClose={() => setDialog(null)} />
      <EditWorkspacesDialog open={dialog === 'edit'} onClose={() => setDialog(null)} />
    </>
  );
}

function WindowMenuItem({ type, open }: { type: PanelTypeId; open: boolean }) {
  const cfg = PANEL_TYPES[type] as { shiftSlot?: number; title: string; icon: string };
  const hint = useBindingLabel(cfg.shiftSlot ? `focusPanel${cfg.shiftSlot}` : '');
  const api = useWorkspaceStore((s) => s.api);
  return (
    <MenuItem
      label={cfg.title}
      checked={open}
      hint={cfg.shiftSlot ? hint : undefined}
      icon={<Icon name={cfg.icon} size={13} />}
      onSelect={() => api && openPanel(api, type)}
    />
  );
}

function WindowMenu() {
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const api = useWorkspaceStore((s) => s.api);
  const openTypes = new Set(api?.panels.map((p) => panelParams(p)?.type) ?? []);
  const byGroup = (Object.keys(PANEL_GROUPS) as PanelGroupId[]).map((g) => ({
    group: g,
    types: (Object.keys(PANEL_TYPES) as PanelTypeId[]).filter((t) => PANEL_TYPES[t].group === g),
  }));

  return (
    <>
      <button
        ref={ref}
        type="button"
        title={WINDOW_MENU.openHint}
        onClick={() => setOpen(!open)}
        className="tcc-chip flex items-center gap-1 rounded px-2 py-1 text-xs"
      >
        {TOP_BAR.windowMenu}
        <Icon name="chevronDown" size={12} />
      </button>
      <Popover anchorRef={ref} open={open} onClose={() => setOpen(false)} width={MENUS.wideWidth}>
        <div onClick={() => setOpen(false)}>
          {byGroup.map(({ group, types }) => (
            <div key={group}>
              <MenuHeading>{PANEL_GROUPS[group]}</MenuHeading>
              {types.map((t) => (
                <WindowMenuItem key={t} type={t} open={openTypes.has(t)} />
              ))}
            </div>
          ))}
        </div>
      </Popover>
    </>
  );
}

export function TopBar() {
  const storageMode = useWorkspaceStore((s) => s.storageMode);
  const setPaletteOpen = useUiStore((s) => s.setPaletteOpen);
  const paletteKey = useBindingLabel('commandPalette');

  return (
    <div
      className="flex shrink-0 items-center gap-2 border-b px-2"
      style={{
        height: SHELL.topBarHeight,
        borderColor: themeColor('border'),
        background: themeColor('background'),
      }}
    >
      <WorkspaceMenu />
      <WindowMenu />
      <div className="flex-1" />
      {storageMode === 'local' && (
        <span
          className="rounded border px-2 py-0.5 text-[10px] tracking-[0.12em] uppercase"
          title={TOP_BAR.storageLocalOnlyHint}
          style={{ borderColor: themeColor('warning'), color: themeColor('warning') }}
        >
          {TOP_BAR.storageLocalOnly}
        </span>
      )}
      <button
        type="button"
        onClick={() => setPaletteOpen(true)}
        className="tcc-chip flex items-center gap-2 rounded px-2 py-1 text-xs"
      >
        <Icon name="search" size={13} />
        <span>{TOP_BAR.paletteButton}</span>
        <span style={{ color: themeColor('textFaint') }}>{paletteKey}</span>
      </button>
    </div>
  );
}
