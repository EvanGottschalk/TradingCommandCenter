// News items and surge events in Postgres (Plans/4 §5): saved by the worker, reloaded on start.
import { desc, gte, inArray, sql } from 'drizzle-orm';
import type { LlmView, NewsItem, SurgeEvent } from '@tcc/core';
import type { Db } from '../client';
import { newsItems, surgeEvents } from '../schema';

const BATCH = 200;

export async function saveNewsItems(db: Db, items: readonly NewsItem[]): Promise<void> {
  for (let i = 0; i < items.length; i += BATCH) {
    const rows = items.slice(i, i + BATCH).map((it) => ({
      id: it.id,
      sourceId: it.sourceId,
      title: it.title,
      url: it.url,
      publishedAt: new Date(it.publishedAt),
      fetchedAt: new Date(it.fetchedAt),
      data: it as unknown as Record<string, unknown>,
    }));
    await db
      .insert(newsItems)
      .values(rows)
      .onConflictDoUpdate({ target: newsItems.id, set: { data: sql`excluded.data` } });
  }
}

/** Store the LLM view of a cluster on the row of its leading item (id = cluster id). */
export async function saveClusterLlm(db: Db, clusterId: string, view: LlmView): Promise<void> {
  await db
    .update(newsItems)
    .set({ llm: view as unknown as Record<string, unknown> })
    .where(inArray(newsItems.id, [clusterId]));
}

/** Items published since `sinceMs`, in fetch order (so clusters rebuild with the same ids). */
export async function loadNewsItems(
  db: Db,
  sinceMs: number,
): Promise<{ items: NewsItem[]; llm: Map<string, LlmView> }> {
  const rows = await db
    .select({ data: newsItems.data, llm: newsItems.llm, id: newsItems.id })
    .from(newsItems)
    .where(gte(newsItems.publishedAt, new Date(sinceMs)))
    .orderBy(newsItems.fetchedAt, newsItems.publishedAt);
  const llm = new Map<string, LlmView>();
  for (const r of rows) if (r.llm) llm.set(r.id, r.llm as unknown as LlmView);
  return { items: rows.map((r) => r.data as unknown as NewsItem), llm };
}

export async function saveSurgeEvent(db: Db, e: SurgeEvent): Promise<void> {
  await db
    .insert(surgeEvents)
    .values({
      id: e.id,
      symbol: e.symbol,
      startedAt: new Date(e.startedAt),
      simulated: e.simulated,
      data: e as unknown as Record<string, unknown>,
    })
    .onConflictDoUpdate({
      target: surgeEvents.id,
      set: { data: sql`excluded.data`, updatedAt: sql`now()` },
    });
}

/** The most recent surge events, newest first. */
export async function loadSurgeEvents(db: Db, limit: number): Promise<SurgeEvent[]> {
  const rows = await db
    .select({ data: surgeEvents.data })
    .from(surgeEvents)
    .orderBy(desc(surgeEvents.startedAt))
    .limit(limit);
  return rows.map((r) => r.data as unknown as SurgeEvent);
}
