import type { MetadataRoute } from 'next';
import * as SITE from '@tcc/config/site_metadata';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE.SITE_NAME,
    short_name: SITE.SITE_PWA_SHORT_NAME,
    description: SITE.SITE_DESCRIPTION,
    start_url: SITE.SITE_PWA_START_URL,
    display: SITE.SITE_PWA_DISPLAY,
    background_color: SITE.SITE_PWA_BACKGROUND_COLOR,
    theme_color: SITE.SITE_THEME_COLOR,
    icons: SITE.SITE_PWA_ICONS,
  };
}
