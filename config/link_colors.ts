// Link color channels (see docs/dev_notes/Features/1 - Panel & Workspace System.md §3.3).
// Panels on the same color follow each other's subject. Used by the panel header link dot,
// the link bus (apps/web/src/lib/workspace/link-bus.ts) and the command palette.

export const LINK_COLORS = [
  { id: 'red', label: 'Red', color: '#ff4d6d' },
  { id: 'blue', label: 'Blue', color: '#4da3ff' },
  { id: 'green', label: 'Green', color: '#3ee68a' },
  { id: 'yellow', label: 'Yellow', color: '#ffd23f' },
  { id: 'purple', label: 'Purple', color: '#b07cff' },
] as const;

export type LinkColorId = (typeof LINK_COLORS)[number]['id'];

// Shown for panels with no link color (pinned to their own subject).
export const NO_LINK = { label: 'Unlinked', color: '#3a4656' } as const;

// Default color new panels get when opened from the Window menu (null = unlinked).
export const DEFAULT_NEW_PANEL_LINK: LinkColorId | null = null;
