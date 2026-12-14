import { z } from 'zod';
import { API_ERRORS } from '@tcc/config/api_routes';
import { getPreferences, savePreferences } from '@tcc/data';
import { getDb, getLocalUserId } from '@/server/db';

export const dynamic = 'force-dynamic';

const PrefsSchema = z.object({
  shortcutOverrides: z.record(z.string(), z.string()),
  currentWorkspaces: z.record(z.string(), z.string()),
});

const unavailable = () => Response.json({ error: API_ERRORS.databaseUnavailable }, { status: 503 });

export async function GET() {
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    return Response.json({ preferences: await getPreferences(handle.db, userId) });
  } catch (err) {
    console.error('[api/preferences] GET failed', err);
    return unavailable();
  }
}

export async function PUT(request: Request) {
  const parsed = PrefsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    await savePreferences(handle.db, userId, parsed.data);
    return Response.json({ ok: true });
  } catch (err) {
    console.error('[api/preferences] PUT failed', err);
    return unavailable();
  }
}
