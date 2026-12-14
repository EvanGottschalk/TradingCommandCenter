// Pure helpers over serialized dockview layouts.
import type { SerializedDockview } from 'dockview-react';
import type { PanelParams } from './types';

type GridNode = { type: 'branch'; data: GridNode[] } | { type: 'leaf'; data: { views: string[] } };

function nodeSignature(node: GridNode): unknown {
  if (node.type === 'leaf') return { l: node.data.views };
  return { b: node.data.map(nodeSignature) };
}

/**
 * A comparable fingerprint of a layout's *structure and panel settings*, ignoring sizes,
 * group ids, active tabs and floating positions. Two layouts with the same signature are
 * "the same workspace" for the purposes of the Workspace menu's modified marker.
 */
export function layoutSignature(layout: SerializedDockview | null | undefined): string {
  if (!layout) return '';
  const panels = Object.fromEntries(
    Object.entries(layout.panels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, p]) => [id, p.params ?? null]),
  );
  return JSON.stringify({
    o: layout.grid.orientation,
    g: nodeSignature(layout.grid.root as unknown as GridNode),
    f: (layout.floatingGroups ?? []).map((f) => f.data?.views ?? []),
    p: (layout.popoutGroups ?? []).map((p) => p.data?.views ?? []),
    panels,
  });
}

export interface LayoutPanel {
  id: string;
  title: string;
  params: PanelParams;
}

/** Panels in a layout, in grid order (then floating, then popped-out). */
export function panelsFromLayout(layout: SerializedDockview): LayoutPanel[] {
  const order: string[] = [];
  const walk = (node: GridNode) => {
    if (node.type === 'leaf') order.push(...node.data.views);
    else node.data.forEach(walk);
  };
  walk(layout.grid.root as unknown as GridNode);
  (layout.floatingGroups ?? []).forEach((f) => order.push(...(f.data?.views ?? [])));
  (layout.popoutGroups ?? []).forEach((p) => order.push(...(p.data?.views ?? [])));
  return order
    .map((id) => layout.panels[id])
    .filter((p): p is NonNullable<typeof p> => !!p && !!p.params)
    .map((p) => ({ id: p.id, title: p.title ?? '', params: p.params as PanelParams }));
}
