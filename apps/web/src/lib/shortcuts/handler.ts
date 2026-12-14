// Global keyboard handling for the panel system. Listeners are attached to the main window and to
// every popped-out panel window, so shortcuts work wherever focus is.
import { PANEL_TYPES, type PanelTypeId } from '@tcc/config/panels';
import {
  cycleTab,
  focusPanelType,
  panelAtElement,
  sendPanelCommand,
  toggleMaximize,
} from '../workspace/dock';
import { usePrefsStore } from '../workspace/prefs';
import { useWorkspaceStore } from '../workspace/store';
import { modalOpen, useUiStore } from '../ui-store';
import { comboMap, isMac } from './bindings';
import { comboFromEvent, isTypingTarget } from './keys';

const mouse: { x: number; y: number; doc: Document | null } = { x: 0, y: 0, doc: null };

const typeBySlot = (slot: number): PanelTypeId | undefined =>
  (Object.keys(PANEL_TYPES) as PanelTypeId[]).find(
    (id) => (PANEL_TYPES[id] as { shiftSlot?: number }).shiftSlot === slot,
  );

function toggleFullScreen(doc: Document) {
  if (doc.fullscreenElement) void doc.exitFullscreen();
  else void doc.documentElement.requestFullscreen?.();
}

/** Run an action. Returns false if the action doesn't apply right now. */
export function runAction(actionId: string, doc: Document = document): boolean {
  const ui = useUiStore.getState();
  if (actionId === 'commandPalette') {
    ui.setPaletteOpen(!ui.paletteOpen);
    return true;
  }
  if (actionId === 'shortcutEditor') {
    ui.setShortcutEditorOpen(true);
    return true;
  }
  if (actionId === 'toggleFullScreen') {
    toggleFullScreen(doc);
    return true;
  }

  const ws = useWorkspaceStore.getState();
  const api = ws.api;
  if (!api) return false;

  const workspaceMatch = /^workspace(\d)$/.exec(actionId);
  if (workspaceMatch) {
    ws.switchToIndex(Number(workspaceMatch[1]) - 1);
    return true;
  }
  const focusMatch = /^focusPanel(\d)$/.exec(actionId);
  if (focusMatch) {
    const type = typeBySlot(Number(focusMatch[1]));
    if (type) focusPanelType(api, type);
    return !!type;
  }

  switch (actionId) {
    case 'maximizeUnderCursor': {
      const target = mouse.doc?.elementFromPoint(mouse.x, mouse.y) ?? null;
      toggleMaximize(api, panelAtElement(api, target) ?? api.activePanel);
      return true;
    }
    case 'maximizeActive':
      toggleMaximize(api, api.activePanel);
      return true;
    case 'resetWorkspace':
      ws.resetToSaved();
      return true;
    case 'nextTab':
      cycleTab(api, 1);
      return true;
    case 'prevTab':
      cycleTab(api, -1);
      return true;
    case 'chartZoomIn':
    case 'chartZoomOut':
    case 'chartZoomFit': {
      const panel = api.activePanel;
      if (!panel) return false;
      const command =
        actionId === 'chartZoomIn' ? 'zoomIn' : actionId === 'chartZoomOut' ? 'zoomOut' : 'zoomFit';
      sendPanelCommand(panel.id, command);
      return true;
    }
    case 'undo':
      return useWorkspaceStore.getState().undo();
    case 'redo':
      return useWorkspaceStore.getState().redo();
  }
  return false;
}

function onKeydown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.repeat) return;
  if (isTypingTarget(e.target)) return;
  const combo = comboFromEvent(e, isMac());
  if (!combo) return;
  const actionId = comboMap(usePrefsStore.getState().shortcutOverrides).get(combo);
  if (!actionId) return;
  // While a modal is open only the palette toggle works.
  if (modalOpen() && actionId !== 'commandPalette') return;
  const doc = (e.target as Node | null)?.ownerDocument ?? document;
  if (runAction(actionId, doc)) e.preventDefault();
}

function onMouseMove(e: MouseEvent) {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  mouse.doc = (e.target as Node | null)?.ownerDocument ?? document;
}

/** Listen for shortcuts in `win`. Returns a function that removes the listeners. */
export function attachShortcutWindow(win: Window): () => void {
  win.addEventListener('keydown', onKeydown);
  win.addEventListener('mousemove', onMouseMove, { passive: true });
  return () => {
    win.removeEventListener('keydown', onKeydown);
    win.removeEventListener('mousemove', onMouseMove);
  };
}
