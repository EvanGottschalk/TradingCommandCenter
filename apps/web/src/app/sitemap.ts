import type { MetadataRoute } from 'next';
import { SITE_SITEMAP_ROUTES, SITE_URL } from '@tcc/config/site_metadata';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.NEXT_PUBLIC_SITE_URL || SITE_URL;
  return SITE_SITEMAP_ROUTES.map((route) => ({
    url: new URL(route.url, base).toString(),
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
}
