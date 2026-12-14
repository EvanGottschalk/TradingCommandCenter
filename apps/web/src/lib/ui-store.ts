// App-level UI state: modals and toasts.
import { create } from 'zustand';
import { TOAST } from '@tcc/config/ui_config';

interface UiState {
  paletteOpen: boolean;
  shortcutEditorOpen: boolean;
  toast: string | null;
  setPaletteOpen: (open: boolean) => void;
  setShortcutEditorOpen: (open: boolean) => void;
  showToast: (message: string) => void;
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export const useUiStore = create<UiState>((set) => ({
  paletteOpen: false,
  shortcutEditorOpen: false,
  toast: null,
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  setShortcutEditorOpen: (shortcutEditorOpen) => set({ shortcutEditorOpen }),
  showToast: (toast) => {
    clearTimeout(toastTimer);
    set({ toast });
    toastTimer = setTimeout(() => set({ toast: null }), TOAST.durationMs);
  },
}));

/** True while a modal owns the keyboard (workspace shortcuts pause). */
export const modalOpen = () => {
  const s = useUiStore.getState();
  return s.paletteOpen || s.shortcutEditorOpen;
};
