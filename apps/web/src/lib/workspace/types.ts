import type { SerializedDockview } from 'dockview-react';
import type { LinkColorId } from '@tcc/config/link_colors';
import type { WorkspaceSectionId } from '@tcc/config/navigation';
import type { PanelTypeId } from '@tcc/config/panels';
import type { TimeframeId } from '@tcc/config/timeframes';
import type { Subject } from '@tcc/core';

export type { Subject } from '@tcc/core';

/** Everything that makes one panel instance what it is. Stored as dockview panel params. */
export interface PanelParams {
  type: PanelTypeId;
  subject: Subject;
  timeframe: TimeframeId;
  linkColor: LinkColorId | null;
  settings: Record<string, unknown>;
}

/** A workspace as stored (server + local mirror). */
export interface WorkspaceRecord {
  id: string;
  section: WorkspaceSectionId;
  name: string;
  sortOrder: number;
  /** Built-in recipe key (config/workspaces.ts) this workspace came from, if any. */
  builtInKey: string | null;
  /** Hidden from the Workspace menu (still saved). */
  hidden: boolean;
  /** null = never saved; built from its recipe on first open. */
  savedLayout: SerializedDockview | null;
  savedAt: string | null;
}

export interface Preferences {
  shortcutOverrides: Record<string, string>;
  currentWorkspaces: Partial<Record<WorkspaceSectionId, string>>;
}

export type StorageMode = 'server' | 'local';
