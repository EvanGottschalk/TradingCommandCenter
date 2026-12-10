// Site-wide metadata used by the Next.js `metadata` and `viewport` exports in apps/web/src/app/layout.tsx.
// Drives <title>, <meta description>, Open Graph (link previews) and Twitter/X cards.

import { DEV_PORTS } from './dev_ports';

// Fallback site URL, used when NEXT_PUBLIC_SITE_URL is not set in .env.
// Used as the base for resolving relative OG/Twitter image paths.
// TODO: set NEXT_PUBLIC_SITE_URL to the production domain once one exists.
export const SITE_URL = `http://localhost:${DEV_PORTS.web}`;

// Short site name. Browser tab suffix and og:site_name.
export const SITE_NAME = 'TradingCommandCenter';

// Default page title.
export const SITE_TITLE = 'TradingCommandCenter - Market Analysis & Forecasting';

// Title template for child pages. `%s` is replaced with the page's own title.
export const SITE_TITLE_TEMPLATE = `%s | ${SITE_NAME}`;

// One-to-two sentence pitch (aim for 150–160 characters).
export const SITE_DESCRIPTION =
  'Professional-grade analysis for crypto and stocks: market, sector and asset sentiment scores, live news impact, risk tools and price-path forecasts.';

// Keywords (largely ignored by Google, still used by some crawlers).
export const SITE_KEYWORDS = [
  'trading',
  'day trading',
  'crypto',
  'cryptocurrency',
  'stocks',
  'technical analysis',
  'fundamental analysis',
  'market sentiment',
  'forecast',
  'risk management',
  'bitcoin',
  'ethereum',
  'solana',
];

// <html lang> attribute.
export const SITE_HTML_LANG = 'en';

// Social preview image (path relative to apps/web/public). Empty string = no image yet.
// Recommended dimensions: 1200x630.
export const SITE_OG_IMAGE = '';
export const SITE_OG_IMAGE_WIDTH = 1200;
export const SITE_OG_IMAGE_HEIGHT = 630;
export const SITE_OG_IMAGE_ALT = `${SITE_NAME} - market analysis command center`;

// Open Graph page type and Twitter card style.
export const SITE_OG_TYPE = 'website';
export const SITE_TWITTER_CARD = 'summary_large_image';

// Twitter/X handle (with leading @). Empty string = omit.
export const SITE_TWITTER_HANDLE = '';

// Default Open Graph locale.
export const SITE_LOCALE = 'en_US';

// Mobile browser chrome color; matches the app background.
export const SITE_THEME_COLOR = '#05070a';

// Dark by default; prevents a white flash before CSS loads.
export const SITE_COLOR_SCHEME: 'dark' | 'light' | 'normal' | 'dark light' | 'light dark' = 'dark';

// Viewport meta tag settings.
export const SITE_VIEWPORT_WIDTH = 'device-width';
export const SITE_VIEWPORT_INITIAL_SCALE = 1;

// -----------------------------------------------------------------------------
// robots.txt — consumed by apps/web/src/app/robots.ts
// TCC is a private tool for now, so crawlers are disallowed everywhere.
// -----------------------------------------------------------------------------
export const SITE_ROBOTS_RULES: Array<{
  userAgent: string | string[];
  allow?: string | string[];
  disallow?: string | string[];
}> = [
  {
    userAgent: '*',
    disallow: '/',
  },
];

// -----------------------------------------------------------------------------
// sitemap.xml — consumed by apps/web/src/app/sitemap.ts
// -----------------------------------------------------------------------------
export const SITE_SITEMAP_ROUTES: Array<{
  url: string;
  changeFrequency: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority: number;
}> = [{ url: '/', changeFrequency: 'weekly', priority: 1.0 }];

// -----------------------------------------------------------------------------
// PWA manifest — consumed by apps/web/src/app/manifest.ts
// -----------------------------------------------------------------------------
export const SITE_PWA_SHORT_NAME = 'TCC';
export const SITE_PWA_BACKGROUND_COLOR = '#05070a';
export const SITE_PWA_DISPLAY: 'standalone' | 'fullscreen' | 'minimal-ui' | 'browser' =
  'standalone';
export const SITE_PWA_START_URL = '/';

// PWA icons (paths relative to apps/web/public). Empty until icons are designed.
// Needs at least a 192x192 and a 512x512 PNG; see https://maskable.app/ for maskable icons.
export const SITE_PWA_ICONS: Array<{
  src: string;
  sizes: string;
  type: string;
  purpose?: 'any' | 'maskable' | 'monochrome';
}> = [];

// -----------------------------------------------------------------------------
// 404 page — consumed by apps/web/src/app/not-found.tsx
// -----------------------------------------------------------------------------
export const NOT_FOUND_TITLE = '404';
export const NOT_FOUND_MESSAGE = 'Signal lost. That page is not on our charts.';
export const NOT_FOUND_CTA_LABEL = 'Back to Command Center';

// -----------------------------------------------------------------------------
// Error boundary — consumed by apps/web/src/app/error.tsx
// -----------------------------------------------------------------------------
export const ERROR_TITLE = 'Something went wrong';
export const ERROR_MESSAGE = 'We hit a snag. You can try again, or head back home.';
export const ERROR_RETRY_LABEL = 'Try again';
export const ERROR_HOME_LABEL = 'Go home';
// Show the raw error message in development only.
export const ERROR_SHOW_DETAILS_IN_DEV = true;

// -----------------------------------------------------------------------------
// Loading state — consumed by apps/web/src/app/loading.tsx
// -----------------------------------------------------------------------------
export const LOADING_LABEL = 'Loading';

// Home route, used by 404/error "go home" links.
export const HOME_HREF = '/';
