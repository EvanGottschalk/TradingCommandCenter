// User preferences: shortcut overrides and the current workspace per section.
import { create } from 'zustand';
import type { WorkspaceSectionId } from '@tcc/config/navigation';
import { PERSISTENCE } from '@tcc/config/ui_config';
import { debounce, fetchServerPrefs, localStore, pushServerPrefs } from './storage';
import type { Preferences } from './types';

const EMPTY: Preferences = { shortcutOverrides: {}, currentWorkspaces: {} };

interface PrefsState extends Preferences {
  loaded: boolean;
  load: () => Promise<void>;
  setShortcut: (actionId: string, combo: string | null) => void;
  resetShortcuts: () => void;
  setCurrentWorkspace: (section: WorkspaceSectionId, id: string) => void;
}

const pushLater = debounce((prefs: Preferences) => {
  void pushServerPrefs(prefs);
}, PERSISTENCE.serverSaveDebounceMs);

function persist(get: () => PrefsState) {
  const { shortcutOverrides, currentWorkspaces } = get();
  const prefs = { shortcutOverrides, currentWorkspaces };
  localStore.setPrefs(prefs);
  pushLater(prefs);
}

let loading: Promise<void> | null = null;

export const usePrefsStore = create<PrefsState>((set, get) => ({
  ...EMPTY,
  loaded: false,
  load: () => {
    loading ??= (async () => {
      const server = await fetchServerPrefs();
      const prefs = server ?? localStore.getPrefs() ?? EMPTY;
      set({ ...EMPTY, ...prefs, loaded: true });
      localStore.setPrefs({ ...EMPTY, ...prefs });
    })();
    return loading;
  },
  setShortcut: (actionId, combo) => {
    const overrides = { ...get().shortcutOverrides };
    // '' means "explicitly unassigned"; deleting the key restores the default.
    if (combo === null) delete overrides[actionId];
    else overrides[actionId] = combo;
    set({ shortcutOverrides: overrides });
    persist(get);
  },
  resetShortcuts: () => {
    set({ shortcutOverrides: {} });
    persist(get);
  },
  setCurrentWorkspace: (section, id) => {
    set({ currentWorkspaces: { ...get().currentWorkspaces, [section]: id } });
    persist(get);
  },
}));
