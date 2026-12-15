// Asset groups: the built-ins from config/assets.ts merged with the user's edits and custom groups
// (asset_groups rows). See Features/4 - Scores & Groups.md.
import { and, asc, eq } from 'drizzle-orm';
import { DEFAULT_GROUPS } from '@tcc/config/assets';
import type { Db } from './client';
import { assetGroups } from './schema';

export interface GroupRecord {
  id: string; // Built-in id or custom slug
  name: string;
  symbols: string[];
  builtIn: boolean;
  /** Built-in group whose members/name the user changed (deleting the edit restores it). */
  edited: boolean;
  hidden: boolean;
}

export interface GroupRow {
  slug: string;
  name: string;
  symbols: string[];
  builtIn: boolean;
  hidden: boolean;
}

/** Built-ins (in config order, with the user's edits applied), then custom groups. */
export function mergeGroups(rows: readonly GroupRow[]): GroupRecord[] {
  const bySlug = new Map(rows.map((r) => [r.slug, r]));
  const builtIns = DEFAULT_GROUPS.map((g): GroupRecord => {
    const edit = bySlug.get(g.id);
    return edit
      ? {
          id: g.id,
          name: edit.name,
          symbols: [...edit.symbols],
          builtIn: true,
          edited: true,
          hidden: edit.hidden,
        }
      : {
          id: g.id,
          name: g.name,
          symbols: [...g.members],
          builtIn: true,
          edited: false,
          hidden: false,
        };
  });
  const builtInIds = new Set(DEFAULT_GROUPS.map((g) => g.id));
  const custom = rows
    .filter((r) => !builtInIds.has(r.slug))
    .map((r): GroupRecord => ({
      id: r.slug,
      name: r.name,
      symbols: [...r.symbols],
      builtIn: false,
      edited: false,
      hidden: r.hidden,
    }));
  return [...builtIns, ...custom];
}

export async function listGroupRows(db: Db, userId: string): Promise<GroupRow[]> {
  const rows = await db
    .select()
    .from(assetGroups)
    .where(eq(assetGroups.ownerUserId, userId))
    .orderBy(asc(assetGroups.createdAt));
  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    symbols: r.symbols,
    builtIn: r.builtIn,
    hidden: r.hidden,
  }));
}

export async function listGroups(db: Db, userId: string): Promise<GroupRecord[]> {
  return mergeGroups(await listGroupRows(db, userId));
}

/** Create or replace a group row (a built-in id stores the user's edited copy). */
export async function saveGroup(db: Db, userId: string, row: GroupRow): Promise<void> {
  const values = {
    name: row.name,
    symbols: row.symbols,
    builtIn: row.builtIn,
    hidden: row.hidden,
    updatedAt: new Date(),
  };
  await db
    .insert(assetGroups)
    .values({ slug: row.slug, ownerUserId: userId, ...values })
    .onConflictDoUpdate({ target: assetGroups.slug, set: values });
}

/** Delete a custom group, or restore a built-in to its default. */
export async function deleteGroup(db: Db, userId: string, slug: string): Promise<void> {
  await db
    .delete(assetGroups)
    .where(and(eq(assetGroups.slug, slug), eq(assetGroups.ownerUserId, userId)));
}
