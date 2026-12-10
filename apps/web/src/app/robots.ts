import type { MetadataRoute } from 'next';
import { SITE_ROBOTS_RULES } from '@tcc/config/site_metadata';

export default function robots(): MetadataRoute.Robots {
  return { rules: SITE_ROBOTS_RULES };
}
