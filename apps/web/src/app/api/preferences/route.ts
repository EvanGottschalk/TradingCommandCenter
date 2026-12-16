import { z } from 'zod';
import { API_ERRORS } from '@tcc/config/api_routes';
import { getPreferences, savePreferences } from '@tcc/data';
import { createLogger } from '@tcc/node-utils/logger';
import { getDb, getLocalUserId } from '@/server/db';
import { withRoute } from '@/server/route';

export const dynamic = 'force-dynamic';

const log = createLogger('api:preferences');

export const GET = withRoute('preferences', 'read', handleGet);
export const PUT = withRoute('preferences', 'read', handlePut);

const PrefsSchema = z.object({
  shortcutOverrides: z.record(z.string(), z.string()),
  currentWorkspaces: z.record(z.string(), z.string()),
});

const unavailable = () => Response.json({ error: API_ERRORS.databaseUnavailable }, { status: 503 });

async function handleGet() {
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    return Response.json({ preferences: await getPreferences(handle.db, userId) });
  } catch (err) {
    log.error('GET failed', err);
    return unavailable();
  }
}

async function handlePut(request: Request) {
  const parsed = PrefsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    await savePreferences(handle.db, userId, parsed.data);
    return Response.json({ ok: true });
  } catch (err) {
    log.error('PUT failed', err);
    return unavailable();
  }
}
