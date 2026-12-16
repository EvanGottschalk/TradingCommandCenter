import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { API_ERROR_CODES, API_ERRORS } from '@tcc/config/api_routes';
import { DEFAULT_GROUPS, GROUP_LIMITS } from '@tcc/config/assets';
import { SCORE_SERVICE } from '@tcc/config/scoring';
import { ASSET_SYMBOL_PATTERN } from '@tcc/config/subjects';
import { deleteGroup, listGroupRows, listGroups, mergeGroups, saveGroup } from '@tcc/data';
import { getDb, getLocalUserId } from '@/server/db';
import { createLogger } from '@tcc/node-utils/logger';
import { getLiveHub } from '@/server/live-hub';
import { withRoute } from '@/server/route';

export const dynamic = 'force-dynamic';

const log = createLogger('api:groups');

export const GET = withRoute('groups', 'read', handleGet);
export const POST = withRoute('groups', 'read', handlePost);
export const PUT = withRoute('groups', 'read', handlePut);
export const DELETE = withRoute('groups', 'read', handleDelete);

const Symbols = z
  .array(z.string().trim().toUpperCase().regex(ASSET_SYMBOL_PATTERN))
  .max(GROUP_LIMITS.maxMembers)
  .transform((list) => [...new Set(list)]);

const GroupBody = z.object({
  name: z.string().trim().min(1).max(GROUP_LIMITS.nameMaxLength),
  symbols: Symbols,
  hidden: z.boolean().default(false),
});
const UpdateBody = GroupBody.extend({ id: z.string().min(1) });

const invalid = (message: string = API_ERRORS.invalidRequest) =>
  Response.json({ error: message, code: API_ERROR_CODES.invalid }, { status: 400 });
const noDatabase = () =>
  Response.json(
    { error: API_ERRORS.databaseUnavailable, code: API_ERROR_CODES.database },
    { status: 503 },
  );

/** Tell the worker to recompute scores with the new groups. */
const notifyWorker = () => getLiveHub()?.publish(SCORE_SERVICE.groupsChangedChannel, '1');

const isBuiltIn = (id: string) => DEFAULT_GROUPS.some((g) => g.id === id);

/** Groups: built-ins with the user's edits, then custom groups. Without a database, the built-ins. */
async function handleGet() {
  const handle = getDb();
  if (!handle) return Response.json({ groups: mergeGroups([]), persisted: false });
  try {
    const userId = await getLocalUserId(handle);
    return Response.json({ groups: await listGroups(handle.db, userId), persisted: true });
  } catch (err) {
    log.error('GET failed', err);
    return Response.json({ groups: mergeGroups([]), persisted: false });
  }
}

async function handlePost(request: Request) {
  const body = GroupBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalid(body.error.message);
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    const rows = await listGroupRows(handle.db, userId);
    if (rows.filter((r) => !isBuiltIn(r.slug)).length >= GROUP_LIMITS.maxCustomGroups) {
      return Response.json(
        { error: API_ERRORS.groupLimit, code: API_ERROR_CODES.invalid },
        { status: 409 },
      );
    }
    const id = `${GROUP_LIMITS.customSlugPrefix}${randomUUID().slice(0, 8)}`;
    await saveGroup(handle.db, userId, { slug: id, builtIn: false, ...body.data });
    notifyWorker();
    return Response.json({ id });
  } catch (err) {
    log.error('POST failed', err);
    return noDatabase();
  }
}

async function handlePut(request: Request) {
  const body = UpdateBody.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalid(body.error.message);
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    const { id, ...rest } = body.data;
    const builtIn = isBuiltIn(id);
    if (!builtIn) {
      const rows = await listGroupRows(handle.db, userId);
      if (!rows.some((r) => r.slug === id)) {
        return Response.json(
          { error: API_ERRORS.groupNotFound, code: API_ERROR_CODES.invalid },
          { status: 404 },
        );
      }
    }
    await saveGroup(handle.db, userId, { slug: id, builtIn, ...rest });
    notifyWorker();
    return Response.json({ ok: true });
  } catch (err) {
    log.error('PUT failed', err);
    return noDatabase();
  }
}

/** Delete a custom group, or restore a built-in group to its default members. */
async function handleDelete(request: Request) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) return invalid();
  const handle = getDb();
  if (!handle) return noDatabase();
  try {
    const userId = await getLocalUserId(handle);
    await deleteGroup(handle.db, userId, id);
    notifyWorker();
    return Response.json({ ok: true });
  } catch (err) {
    log.error('DELETE failed', err);
    return noDatabase();
  }
}
