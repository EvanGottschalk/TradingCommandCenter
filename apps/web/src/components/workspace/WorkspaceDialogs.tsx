'use client';

import { useState } from 'react';
import { DIALOGS } from '@tcc/config/ui_config';
import { WORKSPACE_MENU } from '@tcc/config/ui_text';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { themeColor } from '@/lib/theme-vars';
import { Dialog } from '../ui/Dialog';
import { Icon } from '../ui/icons';

function nameError(name: string, taken: string[]): string | null {
  const n = name.trim();
  if (!n) return WORKSPACE_MENU.nameRequired;
  if (taken.some((t) => t.toLowerCase() === n.toLowerCase())) return WORKSPACE_MENU.nameTaken;
  return null;
}

export function SaveAsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const saveAsNew = useWorkspaceStore((s) => s.saveAsNew);
  const [name, setName] = useState<string>(WORKSPACE_MENU.nameDefault);
  const error = nameError(
    name,
    workspaces.map((w) => w.name),
  );

  const submit = () => {
    if (error) return;
    saveAsNew(name.trim());
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORKSPACE_MENU.saveAsTitle}
      width={DIALOGS.width}
      closeLabel={WORKSPACE_MENU.cancel}
    >
      <label className="mb-1 block text-xs" style={{ color: themeColor('textMuted') }}>
        {WORKSPACE_MENU.nameLabel}
      </label>
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        className="tcc-input w-full rounded px-2 py-1.5"
      />
      <div className="mt-1 h-4 text-xs" style={{ color: themeColor('danger') }}>
        {error && name.trim() ? error : ''}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" className="tcc-button rounded px-3 py-1.5 text-xs" onClick={onClose}>
          {WORKSPACE_MENU.cancel}
        </button>
        <button
          type="button"
          disabled={!!error}
          className="tcc-button-primary rounded px-3 py-1.5 text-xs disabled:opacity-40"
          onClick={submit}
        >
          {WORKSPACE_MENU.save}
        </button>
      </div>
    </Dialog>
  );
}

export function EditWorkspacesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const { rename, remove, move, setHidden } = useWorkspaceStore.getState();
  const list = [...workspaces].sort((a, b) => a.sortOrder - b.sortOrder);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  const commitRename = () => {
    if (!editing) return;
    const others = workspaces.filter((w) => w.id !== editing.id).map((w) => w.name);
    if (!nameError(editing.name, others)) rename(editing.id, editing.name.trim());
    setEditing(null);
  };

  let visibleIndex = 0;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={WORKSPACE_MENU.editTitle}
      width={DIALOGS.width}
      closeLabel={WORKSPACE_MENU.done}
    >
      <p className="mb-3 text-xs" style={{ color: themeColor('textMuted') }}>
        {WORKSPACE_MENU.editHint}
      </p>
      <ul className="flex flex-col gap-1">
        {list.map((w, i) => {
          const number = w.hidden ? null : ++visibleIndex;
          return (
            <li
              key={w.id}
              className="flex items-center gap-2 rounded border px-2 py-1"
              style={{ borderColor: themeColor('border'), opacity: w.hidden ? 0.55 : 1 }}
            >
              <span className="w-4 text-right text-xs" style={{ color: themeColor('textFaint') }}>
                {number ?? ''}
              </span>
              {editing?.id === w.id ? (
                <input
                  autoFocus
                  value={editing.name}
                  onChange={(e) => setEditing({ id: w.id, name: e.target.value })}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setEditing(null);
                    }
                  }}
                  className="tcc-input flex-1 rounded px-1.5 py-0.5 text-xs"
                />
              ) : (
                <button
                  type="button"
                  className="flex-1 truncate text-left text-xs"
                  title={WORKSPACE_MENU.rename}
                  onDoubleClick={() => setEditing({ id: w.id, name: w.name })}
                >
                  {w.name}
                </button>
              )}
              <button
                type="button"
                className="tcc-icon-button rounded p-1"
                title={WORKSPACE_MENU.rename}
                onClick={() => setEditing({ id: w.id, name: w.name })}
              >
                <Icon name="edit" size={13} />
              </button>
              <button
                type="button"
                className="tcc-icon-button rounded p-1"
                title={WORKSPACE_MENU.show}
                onClick={() => setHidden(w.id, !w.hidden)}
              >
                <Icon name={w.hidden ? 'eyeOff' : 'eye'} size={13} />
              </button>
              <button
                type="button"
                disabled={i === 0}
                className="tcc-icon-button rounded p-1 disabled:opacity-30"
                title={WORKSPACE_MENU.moveUp}
                onClick={() => move(w.id, -1)}
              >
                <Icon name="up" size={13} />
              </button>
              <button
                type="button"
                disabled={i === list.length - 1}
                className="tcc-icon-button rounded p-1 disabled:opacity-30"
                title={WORKSPACE_MENU.moveDown}
                onClick={() => move(w.id, 1)}
              >
                <Icon name="down" size={13} />
              </button>
              <button
                type="button"
                disabled={list.length <= 1}
                className="tcc-icon-button rounded p-1 disabled:opacity-30"
                title={list.length <= 1 ? WORKSPACE_MENU.cannotDeleteLast : WORKSPACE_MENU.remove}
                style={{ color: themeColor('danger') }}
                onClick={() => remove(w.id)}
              >
                <Icon name="close" size={13} />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          className="tcc-button-primary rounded px-3 py-1.5 text-xs"
          onClick={onClose}
        >
          {WORKSPACE_MENU.done}
        </button>
      </div>
    </Dialog>
  );
}
