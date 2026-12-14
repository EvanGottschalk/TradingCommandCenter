import 'server-only';
import { createDb, ensureLocalUser, type DbHandle } from '@tcc/data';

// One DB handle per server process (kept on globalThis so dev hot-reloads don't leak pools).
const g = globalThis as unknown as { __tccDb?: DbHandle; __tccUserId?: Promise<string> };

/** null when DATABASE_URL isn't configured (the client then falls back to browser storage). */
export function getDb(): DbHandle | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  g.__tccDb ??= createDb(url);
  return g.__tccDb;
}

export async function getLocalUserId(handle: DbHandle): Promise<string> {
  g.__tccUserId ??= ensureLocalUser(handle.db).catch((err: unknown) => {
    g.__tccUserId = undefined;
    throw err;
  });
  return g.__tccUserId;
}
