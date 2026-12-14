// Data access for the web API. Single-user mode: everything belongs to the one local user,
// created on first use (schema is multi-user ready).
import { and, asc, eq, notInArray } from 'drizzle-orm';
import { LOCAL_USER } from '@tcc/config/api_routes';
import type { Db } from './client';
import { userPreferences, users, workspaces } from './schema';

export interface WorkspaceRow {
  id: string;
  section: string;
  name: string;
  sortOrder: number;
  builtInKey: string | null;
  hidden: boolean;
  savedLayout: unknown | null;
  savedAt: string | null;
}

export interface PreferencesRow {
  shortcutOverrides: Record<string, string>;
  currentWorkspaces: Record<string, string>;
}

/** Id of the single local user, creating it if needed. */
export async function ensureLocalUser(db: Db): Promise<string> {
  const existing = await db
    .select({ id: users.id })
    .from(users)
    .orderBy(asc(users.createdAt))
    .limit(1);
  if (existing[0]) return existing[0].id;
  const [created] = await db
    .insert(users)
    .values({ displayName: LOCAL_USER.displayName })
    .returning({ id: users.id });
  return created!.id;
}

/** PanelInstance list from a dockview layout's panel params (for the `panels` column). */
function panelsOf(layout: unknown): unknown[] {
  const panels = (layout as { panels?: Record<string, { params?: unknown }> } | null)?.panels;
  return panels ? Object.values(panels).map((p) => p.params ?? null) : [];
}

export async function listWorkspaces(
  db: Db,
  userId: string,
  section: string,
): Promise<WorkspaceRow[]> {
  const rows = await db
    .select()
    .from(workspaces)
    .where(and(eq(workspaces.userId, userId), eq(workspaces.section, section)))
    .orderBy(asc(workspaces.sortOrder));
  return rows.map((r) => ({
    id: r.id,
    section: r.section,
    name: r.name,
    sortOrder: r.sortOrder,
    builtInKey: r.builtInKey,
    hidden: r.hidden,
    savedLayout: r.layout ?? null,
    savedAt: r.savedAt ? r.savedAt.toISOString() : null,
  }));
}

/** Make the stored workspaces for (user, section) exactly `rows`. */
export async function replaceWorkspaces(
  db: Db,
  userId: string,
  section: string,
  rows: WorkspaceRow[],
): Promise<void> {
  await db.transaction(async (tx) => {
    const ids = rows.map((r) => r.id);
    const scope = and(eq(workspaces.userId, userId), eq(workspaces.section, section));
    await tx
      .delete(workspaces)
      .where(ids.length ? and(scope, notInArray(workspaces.id, ids)) : scope);
    // Names are unique per (user, section); clear them first so renames/swaps don't collide.
    for (const r of rows) {
      await tx
        .update(workspaces)
        .set({ name: `${r.id}` })
        .where(and(eq(workspaces.id, r.id), eq(workspaces.userId, userId)));
    }
    for (const r of rows) {
      const values = {
        name: r.name,
        sortOrder: r.sortOrder,
        builtInKey: r.builtInKey,
        hidden: r.hidden,
        layout: r.savedLayout ?? null,
        panels: panelsOf(r.savedLayout),
        savedAt: r.savedAt ? new Date(r.savedAt) : null,
      };
      await tx
        .insert(workspaces)
        .values({ id: r.id, userId, section, ...values })
        .onConflictDoUpdate({ target: workspaces.id, set: values });
    }
  });
}

export async function getPreferences(db: Db, userId: string): Promise<PreferencesRow> {
  const [row] = await db
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return {
    shortcutOverrides: row?.shortcutOverrides ?? {},
    currentWorkspaces: row?.currentWorkspaces ?? {},
  };
}

export async function savePreferences(
  db: Db,
  userId: string,
  prefs: PreferencesRow,
): Promise<void> {
  const values = { ...prefs, updatedAt: new Date() };
  await db
    .insert(userPreferences)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: userPreferences.userId, set: values });
}
