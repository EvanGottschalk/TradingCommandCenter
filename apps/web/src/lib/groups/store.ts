'use client';
// The user's groups (built-ins with edits + custom groups), loaded once per window from
// /api/groups. Until it loads (or without a database) the built-ins from config are used.
import { create } from 'zustand';
import { DEFAULT_GROUPS } from '@tcc/config/assets';
import { API_ROUTES } from '@tcc/config/api_routes';

export interface Group {
  id: string;
  name: string;
  symbols: string[];
  builtIn: boolean;
  edited: boolean;
  hidden: boolean;
}

interface GroupState {
  groups: Group[];
  /** True when groups are stored on the server (edits possible). */
  persisted: boolean;
  loaded: boolean;
}

const builtIns = (): Group[] =>
  DEFAULT_GROUPS.map((g) => ({
    id: g.id,
    name: g.name,
    symbols: [...g.members],
    builtIn: true,
    edited: false,
    hidden: false,
  }));

export const useGroupStore = create<GroupState>(() => ({
  groups: builtIns(),
  persisted: false,
  loaded: false,
}));

let loading: Promise<void> | null = null;

export function loadGroups(force = false): Promise<void> {
  if (useGroupStore.getState().loaded && !force) return Promise.resolve();
  loading ??= fetch(API_ROUTES.groups)
    .then((r) => r.json() as Promise<{ groups: Group[]; persisted: boolean }>)
    .then((body) =>
      useGroupStore.setState({ groups: body.groups, persisted: body.persisted, loaded: true }),
    )
    .catch(() => useGroupStore.setState({ loaded: true }))
    .finally(() => {
      loading = null;
    });
  return loading;
}

export interface GroupDraft {
  name: string;
  symbols: string[];
  hidden: boolean;
}

async function send(method: string, url: string, body?: unknown): Promise<{ id?: string }> {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const out = (await res.json()) as { id?: string };
  await loadGroups(true);
  return out;
}

/** Create a custom group; resolves to its id. */
export async function createGroup(draft: GroupDraft): Promise<string> {
  return (await send('POST', API_ROUTES.groups, draft)).id ?? '';
}

export async function updateGroup(id: string, draft: GroupDraft): Promise<void> {
  await send('PUT', API_ROUTES.groups, { id, ...draft });
}

/** Delete a custom group, or restore a built-in to its default. */
export async function removeGroup(id: string): Promise<void> {
  await send('DELETE', `${API_ROUTES.groups}?id=${encodeURIComponent(id)}`);
}

/** Display name of a group id (built-in default name until groups load). */
export function groupName(id: string): string {
  return useGroupStore.getState().groups.find((g) => g.id === id)?.name ?? id;
}

/** Visible groups (for pickers and the heatmap). */
export const visibleGroups = (groups: readonly Group[]) => groups.filter((g) => !g.hidden);
