// Workspace state for the active section: the list of workspaces, which one is current,
// whether it has unsaved changes, and the actions behind the Workspace menu.
//
// Model (mirrors Premiere Pro):
// - Each workspace has a *saved* layout and, when edited, a *live* layout (kept in localStorage,
//   so unsaved changes survive reloads and switching away and back).
// - "Modified" = live layout differs from saved (structure + panel settings; sizes ignored).
import type { DockviewApi, SerializedDockview } from 'dockview-react';
import { create } from 'zustand';
import type { WorkspaceSectionId } from '@tcc/config/navigation';
import { LAYOUT_HISTORY, PERSISTENCE } from '@tcc/config/ui_config';
import { BUILT_IN_WORKSPACES, type BuiltInWorkspace } from '@tcc/config/workspaces';
import { applyRecipe, newId } from './dock';
import { layoutSignature } from './layout';
import { rebuildChannels, setParamsChangedListener } from './link-bus';
import { usePrefsStore } from './prefs';
import { debounce, fetchServerWorkspaces, localStore, pushServerWorkspaces } from './storage';
import type { StorageMode, WorkspaceRecord } from './types';

interface WorkspaceState {
  section: WorkspaceSectionId | null;
  status: 'idle' | 'loading' | 'ready';
  storageMode: StorageMode;
  workspaces: WorkspaceRecord[];
  currentId: string | null;
  modified: boolean;
  api: DockviewApi | null;

  init: (section: WorkspaceSectionId) => Promise<void>;
  attachApi: (api: DockviewApi | null) => void;
  notifyChange: () => void;
  switchTo: (id: string) => void;
  switchToIndex: (index: number) => void;
  saveCurrent: () => void;
  saveAsNew: (name: string) => void;
  /** Build a recipe into a new (ordinary, deletable) workspace and switch to it. */
  createFromRecipe: (recipe: BuiltInWorkspace) => void;
  resetToSaved: () => void;
  resetToFactory: () => void;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
  move: (id: string, delta: -1 | 1) => void;
  setHidden: (id: string, hidden: boolean) => void;
  resetAll: () => void;
  /** Layout undo/redo (our own snapshot stack; dockview's layoutHistory is an enterprise feature). */
  undo: () => boolean;
  redo: () => boolean;
}

const recipeFor = (key: string | null) =>
  key ? BUILT_IN_WORKSPACES.find((w) => w.key === key) : undefined;

function seedBuiltIns(section: WorkspaceSectionId): WorkspaceRecord[] {
  return BUILT_IN_WORKSPACES.filter((w) => w.section === section).map((w, i) => ({
    id: newId(),
    section,
    name: w.name,
    sortOrder: i,
    builtInKey: w.key,
    hidden: false,
    savedLayout: null,
    savedAt: null,
  }));
}

const sorted = (list: WorkspaceRecord[]) => [...list].sort((a, b) => a.sortOrder - b.sortOrder);
const renumber = (list: WorkspaceRecord[]) => sorted(list).map((w, i) => ({ ...w, sortOrder: i }));

export const visibleWorkspaces = (list: WorkspaceRecord[]) => sorted(list).filter((w) => !w.hidden);

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  /** While true, layout events come from us loading a layout, not from the user. */
  let suppress = false;
  /** dockview layout-change subscription for the attached api. */
  let layoutSub: { dispose: () => void } | null = null;

  const current = () => get().workspaces.find((w) => w.id === get().currentId) ?? null;

  const pushLater = debounce((section: WorkspaceSectionId, list: WorkspaceRecord[]) => {
    void pushServerWorkspaces(section, list).then((ok) => {
      if (!ok && get().storageMode === 'server') set({ storageMode: 'local' });
      if (ok && get().storageMode === 'local') set({ storageMode: 'server' });
    });
  }, PERSISTENCE.serverSaveDebounceMs);

  const persist = (list: WorkspaceRecord[]) => {
    const section = get().section;
    if (!section) return;
    set({ workspaces: list });
    localStore.setWorkspaces(section, list);
    pushLater(section, list);
  };

  const patch = (id: string, changes: Partial<WorkspaceRecord>) =>
    persist(get().workspaces.map((w) => (w.id === id ? { ...w, ...changes } : w)));

  // Undo/redo: layout snapshots taken whenever the (debounced) layout settles after a user change.
  let past: SerializedDockview[] = [];
  let future: SerializedDockview[] = [];
  let lastSnapshot: SerializedDockview | null = null;

  /** Compare the live layout with the saved one and store the live layout if it differs. */
  const trackLive = () => {
    const { api } = get();
    const ws = current();
    if (!api || !ws || suppress) return;
    const live = api.toJSON();
    if (lastSnapshot && JSON.stringify(live) !== JSON.stringify(lastSnapshot)) {
      past.push(lastSnapshot);
      if (past.length > LAYOUT_HISTORY.maxSteps) past.shift();
      future = [];
    }
    lastSnapshot = live;
    const modified = layoutSignature(live) !== layoutSignature(ws.savedLayout);
    localStore.setLive(ws.id, modified ? live : null);
    if (modified !== get().modified) set({ modified });
  };
  const trackLiveLater = debounce(trackLive, PERSISTENCE.autosaveDebounceMs);

  /** After we load a layout: re-sync link channels, then resume tracking from the new baseline. */
  const settle = (api: DockviewApi) => {
    rebuildChannels(api);
    // dockview emits layout events asynchronously after fromJSON; ignore them.
    setTimeout(() => {
      suppress = false;
      lastSnapshot = api.toJSON();
      trackLive();
    }, 0);
  };

  const finishLoad = (api: DockviewApi) => {
    past = [];
    future = [];
    settle(api);
  };

  const step = (from: SerializedDockview[], to: SerializedDockview[]): boolean => {
    const { api } = get();
    trackLiveLater.flush();
    const target = from.pop();
    if (!api || !target || !lastSnapshot) return false;
    to.push(lastSnapshot);
    suppress = true;
    api.fromJSON(target);
    settle(api);
    return true;
  };

  /** Put a workspace into dockview: its live layout, else saved, else build from its recipe. */
  const loadIntoApi = (ws: WorkspaceRecord) => {
    const { api } = get();
    if (!api) return;
    suppress = true;
    const layout: SerializedDockview | null = localStore.getLive(ws.id) ?? ws.savedLayout;
    let loaded = false;
    if (layout) {
      try {
        api.fromJSON(layout);
        loaded = true;
      } catch {
        localStore.setLive(ws.id, null);
      }
    }
    if (!loaded) {
      const recipe = recipeFor(ws.builtInKey);
      if (recipe) applyRecipe(api, recipe);
      else api.clear();
    }
    if (!ws.savedLayout)
      patch(ws.id, { savedLayout: api.toJSON(), savedAt: new Date().toISOString() });
    set({ modified: false });
    finishLoad(api);
  };

  setParamsChangedListener(() => trackLiveLater());

  return {
    section: null,
    status: 'idle',
    storageMode: 'server',
    workspaces: [],
    currentId: null,
    modified: false,
    api: null,

    init: async (section) => {
      if (get().section === section && get().status !== 'idle') return;
      set({ section, status: 'loading' });
      await usePrefsStore.getState().load();
      const server = await fetchServerWorkspaces(section);
      const local = localStore.getWorkspaces(section);
      let list: WorkspaceRecord[];
      let storageMode: StorageMode = 'server';
      if (server === null) {
        storageMode = 'local';
        list = local ?? seedBuiltIns(section);
      } else if (server.length > 0) {
        list = server;
      } else {
        list = local && local.length > 0 ? local : seedBuiltIns(section);
      }
      list = renumber(list);
      const preferred = usePrefsStore.getState().currentWorkspaces[section];
      const currentId =
        list.find((w) => w.id === preferred)?.id ?? visibleWorkspaces(list)[0]?.id ?? list[0]!.id;
      set({ storageMode, currentId, status: 'ready' });
      persist(list);
      const ws = current();
      if (ws) loadIntoApi(ws);
    },

    attachApi: (api) => {
      if (api === get().api) return;
      layoutSub?.dispose();
      layoutSub = null;
      if (!api) {
        // Panel area is unmounting (e.g. navigating to Settings): save the live layout first.
        trackLiveLater.flush();
        set({ api: null });
        return;
      }
      set({ api });
      layoutSub = api.onDidLayoutChange(() => trackLiveLater());
      const ws = current();
      if (get().status === 'ready' && ws) loadIntoApi(ws);
    },

    notifyChange: () => trackLiveLater(),

    switchTo: (id) => {
      const target = get().workspaces.find((w) => w.id === id);
      if (!target || id === get().currentId) return;
      trackLiveLater.flush();
      set({ currentId: id });
      const section = get().section;
      if (section) usePrefsStore.getState().setCurrentWorkspace(section, id);
      loadIntoApi(target);
    },

    switchToIndex: (index) => {
      const target = visibleWorkspaces(get().workspaces)[index];
      if (target) get().switchTo(target.id);
    },

    saveCurrent: () => {
      const { api } = get();
      const ws = current();
      if (!api || !ws) return;
      patch(ws.id, { savedLayout: api.toJSON(), savedAt: new Date().toISOString() });
      localStore.setLive(ws.id, null);
      set({ modified: false });
    },

    saveAsNew: (name) => {
      const { api, section, workspaces } = get();
      const ws = current();
      if (!api || !section) return;
      const record: WorkspaceRecord = {
        id: newId(),
        section,
        name,
        sortOrder: workspaces.length,
        builtInKey: null,
        hidden: false,
        savedLayout: api.toJSON(),
        savedAt: new Date().toISOString(),
      };
      // The changes now belong to the new workspace; the old one reverts to its saved layout.
      if (ws) localStore.setLive(ws.id, null);
      persist([...workspaces, record]);
      set({ currentId: record.id, modified: false });
      usePrefsStore.getState().setCurrentWorkspace(section, record.id);
    },

    createFromRecipe: (recipe) => {
      const { api, section } = get();
      if (!api || !section) return;
      trackLiveLater.flush(); // keep the current workspace's unsaved changes
      suppress = true;
      applyRecipe(api, recipe);
      const record: WorkspaceRecord = {
        id: newId(),
        section,
        name: recipe.name,
        sortOrder: get().workspaces.length,
        builtInKey: null,
        hidden: false,
        savedLayout: api.toJSON(),
        savedAt: new Date().toISOString(),
      };
      persist([...get().workspaces, record]);
      set({ currentId: record.id, modified: false });
      usePrefsStore.getState().setCurrentWorkspace(section, record.id);
      finishLoad(api);
    },

    resetToSaved: () => {
      const ws = current();
      if (!ws) return;
      localStore.setLive(ws.id, null);
      loadIntoApi(ws);
    },

    resetToFactory: () => {
      const ws = current();
      const recipe = recipeFor(ws?.builtInKey ?? null);
      const { api } = get();
      if (!ws || !recipe || !api) return;
      suppress = true;
      applyRecipe(api, recipe);
      localStore.setLive(ws.id, null);
      patch(ws.id, { savedLayout: api.toJSON(), savedAt: new Date().toISOString() });
      set({ modified: false });
      finishLoad(api);
    },

    rename: (id, name) => patch(id, { name }),

    remove: (id) => {
      const list = get().workspaces;
      if (list.length <= 1) return;
      const remaining = renumber(list.filter((w) => w.id !== id));
      localStore.setLive(id, null);
      persist(remaining);
      if (get().currentId === id) {
        const next = visibleWorkspaces(remaining)[0] ?? remaining[0]!;
        set({ currentId: null });
        get().switchTo(next.id);
      }
    },

    move: (id, delta) => {
      const list = sorted(get().workspaces);
      const i = list.findIndex((w) => w.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j]!, list[i]!];
      persist(renumber(list));
    },

    setHidden: (id, hidden) => patch(id, { hidden }),

    resetAll: () => {
      const { section, workspaces } = get();
      if (!section) return;
      workspaces.forEach((w) => localStore.setLive(w.id, null));
      const fresh = seedBuiltIns(section);
      persist(fresh);
      set({ currentId: null });
      get().switchTo(fresh[0]!.id);
    },

    undo: () => step(past, future),
    redo: () => step(future, past),
  };
});
