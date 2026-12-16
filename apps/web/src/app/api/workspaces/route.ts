import { z } from 'zod';
import { API_ERRORS } from '@tcc/config/api_routes';
import { WORKSPACE_SECTIONS } from '@tcc/config/navigation';
import { listWorkspaces, replaceWorkspaces } from '@tcc/data';
import { createLogger } from '@tcc/node-utils/logger';
import { getDb, getLocalUserId } from '@/server/db';
import { withRoute } from '@/server/route';

export const dynamic = 'force-dynamic';

const log = createLogger('api:workspaces');

export const GET = withRoute('workspaces', 'read', handleGet);
export const PUT = withRoute('workspaces', 'read', handlePut);

const Section = z.enum(WORKSPACE_SECTIONS);

const WorkspaceSchema = z.object({
  id: z.uuid(),
  section: Section,
  name: z.string().trim().min(1),
  sortOrder: z.number().int().nonnegative(),
  builtInKey: z.string().nullable(),
  hidden: z.boolean(),
  savedLayout: z.record(z.string(), z.unknown()).nullable(),
  savedAt: z.string().nullable(),
});

const PutBody = z.object({ section: Section, workspaces: z.array(WorkspaceSchema) });

const unavailable = () => Response.json({ error: API_ERRORS.databaseUnavailable }, { status: 503 });

async function handleGet(request: Request) {
  const section = Section.safeParse(new URL(request.url).searchParams.get('section'));
  if (!section.success) return Response.json({ error: API_ERRORS.invalidSection }, { status: 400 });
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    return Response.json({ workspaces: await listWorkspaces(handle.db, userId, section.data) });
  } catch (err) {
    log.error('GET failed', err);
    return unavailable();
  }
}

async function handlePut(request: Request) {
  const parsed = PutBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.message }, { status: 400 });
  const handle = getDb();
  if (!handle) return unavailable();
  try {
    const userId = await getLocalUserId(handle);
    const rows = parsed.data.workspaces.filter((w) => w.section === parsed.data.section);
    await replaceWorkspaces(handle.db, userId, parsed.data.section, rows);
    return Response.json({ ok: true });
  } catch (err) {
    log.error('PUT failed', err);
    return unavailable();
  }
}
