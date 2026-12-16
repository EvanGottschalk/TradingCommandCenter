// Persistence: the server (Postgres via /api routes) is the source of truth for saved workspaces
// and preferences; localStorage mirrors them (fallback when the server is unreachable) and holds
// each workspace's live, unsaved layout.
import type { SerializedDockview } from 'dockview-react';
import { API_ROUTES, API_TIMEOUT_MS } from '@tcc/config/api_routes';
import type { WorkspaceSectionId } from '@tcc/config/navigation';
import { PERSISTENCE } from '@tcc/config/ui_config';
import type { Preferences, WorkspaceRecord } from './types';

const key = (...parts: string[]) => PERSISTENCE.storagePrefix + parts.join(':');

function readJSON<T>(k: string): T | null {
  try {
    const raw = window.localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJSON(k: string, value: unknown): void {
  try {
    if (value === null) window.localStorage.removeItem(k);
    else window.localStorage.setItem(k, JSON.stringify(value));
  } catch {
    // Storage full or unavailable: nothing more we can do locally.
  }
}

export const localStore = {
  getWorkspaces: (section: WorkspaceSectionId) =>
    readJSON<WorkspaceRecord[]>(key('workspaces', section)),
  setWorkspaces: (section: WorkspaceSectionId, list: WorkspaceRecord[]) =>
    writeJSON(key('workspaces', section), list),
  getLive: (id: string) => readJSON<SerializedDockview>(key('live', id)),
  setLive: (id: string, layout: SerializedDockview | null) => writeJSON(key('live', id), layout),
  getPrefs: () => readJSON<Preferences>(key('prefs')),
  setPrefs: (prefs: Preferences) => writeJSON(key('prefs'), prefs),
  /** Command palette recents (this browser only). */
  getPaletteRecent: <T>() => readJSON<T[]>(key('paletteRecent')),
  setPaletteRecent: <T>(items: T[]) => writeJSON(key('paletteRecent'), items),
};

async function request<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'content-type': 'application/json', ...init?.headers },
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** null = server unavailable. */
export async function fetchServerWorkspaces(
  section: WorkspaceSectionId,
): Promise<WorkspaceRecord[] | null> {
  const data = await request<{ workspaces: WorkspaceRecord[] }>(
    `${API_ROUTES.workspaces}?section=${encodeURIComponent(section)}`,
  );
  return data?.workspaces ?? null;
}

export async function pushServerWorkspaces(
  section: WorkspaceSectionId,
  workspaces: WorkspaceRecord[],
): Promise<boolean> {
  const data = await request<{ ok: boolean }>(API_ROUTES.workspaces, {
    method: 'PUT',
    body: JSON.stringify({ section, workspaces }),
  });
  return !!data?.ok;
}

export async function fetchServerPrefs(): Promise<Preferences | null> {
  const data = await request<{ preferences: Preferences }>(API_ROUTES.preferences);
  return data?.preferences ?? null;
}

export async function pushServerPrefs(prefs: Preferences): Promise<boolean> {
  const data = await request<{ ok: boolean }>(API_ROUTES.preferences, {
    method: 'PUT',
    body: JSON.stringify(prefs),
  });
  return !!data?.ok;
}

/** Trailing-edge debounce. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const debounced = (...args: A) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  debounced.flush = (...args: A) => {
    clearTimeout(timer);
    fn(...args);
  };
  return debounced;
}
