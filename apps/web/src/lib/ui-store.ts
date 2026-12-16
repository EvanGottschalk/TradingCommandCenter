// App-level UI state: modals and toasts.
import { create } from 'zustand';
import { TOAST } from '@tcc/config/ui_config';

interface UiState {
  paletteOpen: boolean;
  shortcutEditorOpen: boolean;
  /** Group editor dialog: the group id to select, '' for none, null when closed. */
  groupEditor: string | null;
  toast: string | null;
  /** Performance overlay (Phase 8; palette action or ?perf=1). */
  perfOpen: boolean;
  setPerfOpen: (open: boolean) => void;
  setPaletteOpen: (open: boolean) => void;
  setShortcutEditorOpen: (open: boolean) => void;
  setGroupEditor: (group: string | null) => void;
  showToast: (message: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUiStore = create<UiState>((set) => ({
  paletteOpen: false,
  shortcutEditorOpen: false,
  groupEditor: null,
  toast: null,
  perfOpen: false,
  setPerfOpen: (perfOpen) => set({ perfOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setShortcutEditorOpen: (shortcutEditorOpen) => set({ shortcutEditorOpen }),
  setGroupEditor: (groupEditor) => set({ groupEditor }),
  showToast: (toast) => {
    clearTimeout(toastTimer);
    set({ toast });
    toastTimer = setTimeout(() => set({ toast: null }), TOAST.durationMs);
  },
}));

/** True while a modal owns the keyboard (workspace shortcuts pause). */
export const modalOpen = () => {
  const s = useUiStore.getState();
  return s.paletteOpen || s.shortcutEditorOpen || s.groupEditor !== null;
};
