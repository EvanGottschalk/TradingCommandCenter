import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import 'dockview-react/dist/styles/dockview.css';
import * as SITE from '@tcc/config/site_metadata';
import { themeCssText } from '@/lib/theme-vars';
import './globals.css';

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || SITE.SITE_URL;

const ogImages = SITE.SITE_OG_IMAGE
  ? [
      {
        url: SITE.SITE_OG_IMAGE,
        width: SITE.SITE_OG_IMAGE_WIDTH,
        height: SITE.SITE_OG_IMAGE_HEIGHT,
        alt: SITE.SITE_OG_IMAGE_ALT,
      },
    ]
  : undefined;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: SITE.SITE_NAME,
  title: { default: SITE.SITE_TITLE, template: SITE.SITE_TITLE_TEMPLATE },
  description: SITE.SITE_DESCRIPTION,
  keywords: SITE.SITE_KEYWORDS,
  openGraph: {
    type: SITE.SITE_OG_TYPE,
    url: siteUrl,
    siteName: SITE.SITE_NAME,
    title: SITE.SITE_TITLE,
    description: SITE.SITE_DESCRIPTION,
    locale: SITE.SITE_LOCALE,
    images: ogImages,
  },
  twitter: {
    card: SITE.SITE_TWITTER_CARD,
    title: SITE.SITE_TITLE,
    description: SITE.SITE_DESCRIPTION,
    creator: SITE.SITE_TWITTER_HANDLE || undefined,
    images: ogImages?.map((i) => i.url),
  },
};

export const viewport: Viewport = {
  width: SITE.SITE_VIEWPORT_WIDTH,
  initialScale: SITE.SITE_VIEWPORT_INITIAL_SCALE,
  themeColor: SITE.SITE_THEME_COLOR,
  colorScheme: SITE.SITE_COLOR_SCHEME,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={SITE.SITE_HTML_LANG}>
      <head>
        {/* Theme tokens as a stylesheet so popped-out panel windows receive them too. */}
        <style>{themeCssText()}</style>
      </head>
      <body className="antialiased">{children}</body>
    </html>
  );
}
