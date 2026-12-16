import type { NewsFeed } from '@tcc/core';
import { withRoute } from '@/server/route';
import { SCORES_STATUS } from '@tcc/config/api_routes';
import { NEWS } from '@tcc/config/news';
import { getLiveHub } from '@/server/live-hub';

export const dynamic = 'force-dynamic';

export const GET = withRoute('news', 'read', handleGet);

/** The news feed as the worker's news service left it in Redis (same status codes as scores). */
async function handleGet() {
  const hub = getLiveHub();
  if (!hub) return Response.json({ status: SCORES_STATUS.noRedis, feed: null });
  const text = await hub.read(NEWS.redisFeedKey);
  let feed: NewsFeed | null = null;
  if (text) {
    try {
      feed = JSON.parse(text) as NewsFeed;
    } catch {
      // A corrupt feed is ignored; the worker rewrites it on its next publish.
    }
  }
  const status = feed
    ? SCORES_STATUS.ok
    : hub.ready
      ? SCORES_STATUS.waiting
      : SCORES_STATUS.noRedis;
  return Response.json({ status, feed });
}
