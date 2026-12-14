// Operations on the dockview instance: building built-in layouts, opening panels, maximize,
// undock/pop-out. Kept free of React so shortcuts, menus and the palette can share them.
import type { AddPanelOptions, DockviewApi, IDockviewPanel } from 'dockview-react';
import { PANEL_TYPES, type PanelTypeId } from '@tcc/config/panels';
import { FLOATING_PANEL, POPOUT_URL } from '@tcc/config/ui_config';
import type { BuiltInWorkspace } from '@tcc/config/workspaces';
import { makePanelParams } from './subject';
import type { PanelParams } from './types';

/** dockview component id used for every panel; the panel type lives in params.type. */
export const PANEL_COMPONENT = 'panel';

export const newId = () => crypto.randomUUID();

export function panelParams(panel: IDockviewPanel): PanelParams | undefined {
  return panel.params as PanelParams | undefined;
}

function panelOptions(id: string, params: PanelParams) {
  const type = PANEL_TYPES[params.type];
  return {
    id,
    component: PANEL_COMPONENT,
    title: type.title,
    params,
    minimumWidth: type.minWidth,
    minimumHeight: type.minHeight,
  };
}

/** Replace the current layout with a built-in workspace recipe. */
export function applyRecipe(api: DockviewApi, recipe: BuiltInWorkspace): void {
  api.clear();
  const ids = new Map<string, string>();
  for (const p of recipe.panels) {
    const id = newId();
    const params = makePanelParams(p.type, {
      subject: p.subject,
      timeframe: p.timeframe,
      linkColor: p.link ?? null,
      settings: p.settings,
    });
    const reference = p.place ? ids.get(p.place.ref) : undefined;
    const options: AddPanelOptions<PanelParams> =
      reference && p.place
        ? {
            ...panelOptions(id, params),
            position: { referencePanel: reference, direction: p.place.direction },
            inactive: p.place.direction === 'within',
          }
        : panelOptions(id, params);
    api.addPanel(options);
    ids.set(p.ref, id);
  }
}

/** Open a new panel next to the active frame (Window menu / palette / Shift+N). */
export function openPanel(
  api: DockviewApi,
  type: PanelTypeId,
  overrides: Partial<PanelParams> = {},
): IDockviewPanel {
  const params = makePanelParams(type, overrides);
  const group = api.activeGroup;
  const options: AddPanelOptions<PanelParams> = group
    ? { ...panelOptions(newId(), params), position: { referenceGroup: group, direction: 'right' } }
    : panelOptions(newId(), params);
  return api.addPanel(options);
}

export function toggleMaximize(api: DockviewApi, panel: IDockviewPanel | undefined): void {
  if (api.hasMaximizedGroup()) {
    api.exitMaximizedGroup();
    return;
  }
  if (panel && panel.api.location.type === 'grid') api.maximizeGroup(panel);
}

export function undockPanel(api: DockviewApi, panel: IDockviewPanel): void {
  if (api.hasMaximizedGroup()) api.exitMaximizedGroup();
  api.addFloatingGroup(panel, { width: FLOATING_PANEL.width, height: FLOATING_PANEL.height });
}

/** Resolves false if the browser blocked the pop-up window. */
export function popOutPanel(
  api: DockviewApi,
  panel: IDockviewPanel,
  onOpen?: (win: Window) => void,
): Promise<boolean> {
  if (api.hasMaximizedGroup()) api.exitMaximizedGroup();
  return api.addPopoutGroup(panel, {
    popoutUrl: POPOUT_URL,
    onDidOpen: (e) => onOpen?.(e.window),
  });
}

export function closeOthersInGroup(panel: IDockviewPanel): void {
  for (const other of [...panel.group.panels]) {
    if (other.id !== panel.id) other.api.close();
  }
}

/** Activate the next/previous tab in the active frame. */
export function cycleTab(api: DockviewApi, step: 1 | -1): void {
  const group = api.activeGroup;
  if (!group || group.panels.length < 2) return;
  const i = group.panels.findIndex((p) => p.id === group.activePanel?.id);
  const next = group.panels[(i + step + group.panels.length) % group.panels.length];
  next?.api.setActive();
}

/** Shift+N: focus the next open panel of `type`, or open one if none exists. */
export function focusPanelType(api: DockviewApi, type: PanelTypeId): void {
  const matches = api.panels.filter((p) => panelParams(p)?.type === type);
  if (matches.length === 0) {
    openPanel(api, type);
    return;
  }
  const activeIndex = matches.findIndex((p) => p.id === api.activePanel?.id);
  const target = matches[(activeIndex + 1) % matches.length];
  target?.api.setActive();
}

/** The panel whose frame contains `el` (used for "panel under cursor"). */
export function panelAtElement(api: DockviewApi, el: Element | null): IDockviewPanel | undefined {
  if (!el) return undefined;
  const direct = el.closest('[data-tcc-panel-id]')?.getAttribute('data-tcc-panel-id');
  if (direct) return api.getPanel(direct);
  const group = api.groups.find((g) => g.element.contains(el));
  return group?.activePanel;
}

// Panel-scoped commands (e.g. chart zoom) are broadcast as DOM events; panels that care listen.
export const PANEL_COMMAND_EVENT = 'tcc:panel-command';
export type PanelCommand = 'zoomIn' | 'zoomOut' | 'zoomFit';
export interface PanelCommandDetail {
  panelId: string;
  command: PanelCommand;
}
export function sendPanelCommand(panelId: string, command: PanelCommand): void {
  window.dispatchEvent(
    new CustomEvent<PanelCommandDetail>(PANEL_COMMAND_EVENT, { detail: { panelId, command } }),
  );
}
