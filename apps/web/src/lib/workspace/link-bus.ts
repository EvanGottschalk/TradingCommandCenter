// Link colors: panels on the same color follow each other's subject.
// The source of truth for each panel is its dockview params; this module keeps the
// "current subject per color" so panels joining a color can adopt it.
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { create } from 'zustand';
import type { LinkColorId } from '@tcc/config/link_colors';
import { PANEL_TYPES } from '@tcc/config/panels';
import { panelParams } from './dock';
import { acceptsSubject, sameSubject } from './subject';
import type { PanelParams, Subject } from './types';

interface LinkState {
  channels: Partial<Record<LinkColorId, Subject>>;
  setChannel: (color: LinkColorId, subject: Subject) => void;
  reset: (channels: Partial<Record<LinkColorId, Subject>>) => void;
}

export const useLinkStore = create<LinkState>((set) => ({
  channels: {},
  setChannel: (color, subject) => set((s) => ({ channels: { ...s.channels, [color]: subject } })),
  reset: (channels) => set({ channels }),
}));

type ChangeListener = () => void;
let onParamsChanged: ChangeListener = () => {};
/** The workspace store registers here so param edits update the "modified" marker. */
export function setParamsChangedListener(fn: ChangeListener) {
  onParamsChanged = fn;
}

function update(panel: IDockviewPanel, patch: Partial<PanelParams>) {
  const current = panelParams(panel);
  if (!current) return;
  panel.api.updateParameters({ ...current, ...patch });
}

/** Send a subject to every panel on `color` that accepts that kind of subject. */
export function publishToColor(api: DockviewApi, color: LinkColorId, subject: Subject): void {
  useLinkStore.getState().setChannel(color, subject);
  for (const panel of api.panels) {
    const p = panelParams(panel);
    if (
      p?.linkColor === color &&
      acceptsSubject(p.type, subject) &&
      !sameSubject(p.subject, subject)
    ) {
      update(panel, { subject });
    }
  }
  onParamsChanged();
}

/** Change a panel's subject; linked panels follow. */
export function setPanelSubject(api: DockviewApi, panel: IDockviewPanel, subject: Subject): void {
  const p = panelParams(panel);
  if (!p || !acceptsSubject(p.type, subject)) return;
  if (p.linkColor) {
    publishToColor(api, p.linkColor, subject);
  } else {
    update(panel, { subject });
    onParamsChanged();
  }
}

/** Join/leave a link color. Joining adopts the color's current subject when the panel accepts it. */
export function setPanelLink(panel: IDockviewPanel, color: LinkColorId | null): void {
  const p = panelParams(panel);
  if (!p || !PANEL_TYPES[p.type].linkable) return;
  if (!color) {
    update(panel, { linkColor: null });
    onParamsChanged();
    return;
  }
  const channelSubject = useLinkStore.getState().channels[color];
  if (channelSubject && acceptsSubject(p.type, channelSubject)) {
    update(panel, { linkColor: color, subject: channelSubject });
  } else {
    update(panel, { linkColor: color });
    if (PANEL_TYPES[p.type].subjectChip) useLinkStore.getState().setChannel(color, p.subject);
  }
  onParamsChanged();
}

export function setPanelTimeframe(
  panel: IDockviewPanel,
  timeframe: PanelParams['timeframe'],
): void {
  update(panel, { timeframe });
  onParamsChanged();
}

/** Merge `patch` into a panel's type-specific settings (e.g. a chart's interval). */
export function setPanelSettings(
  api: DockviewApi,
  panelId: string,
  patch: Record<string, unknown>,
): void {
  const panel = api.getPanel(panelId);
  const p = panel ? panelParams(panel) : null;
  if (!panel || !p) return;
  update(panel, { settings: { ...p.settings, ...patch } });
  onParamsChanged();
}

/** Rebuild channel subjects from the panels in a freshly loaded layout. */
export function rebuildChannels(api: DockviewApi): void {
  const channels: Partial<Record<LinkColorId, Subject>> = {};
  for (const panel of api.panels) {
    const p = panelParams(panel);
    if (p?.linkColor && !channels[p.linkColor] && PANEL_TYPES[p.type].subjectChip) {
      channels[p.linkColor] = p.subject;
    }
  }
  useLinkStore.getState().reset(channels);
}
