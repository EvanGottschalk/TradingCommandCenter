import Link from 'next/link';
import {
  HOME_HREF,
  NOT_FOUND_CTA_LABEL,
  NOT_FOUND_MESSAGE,
  NOT_FOUND_TITLE,
} from '@tcc/config/site_metadata';
import { themeColor } from '@/lib/theme-vars';

export default function NotFound() {
  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-5xl tracking-[0.3em]" style={{ color: themeColor('accent') }}>
        {NOT_FOUND_TITLE}
      </h1>
      <p style={{ color: themeColor('textMuted') }}>{NOT_FOUND_MESSAGE}</p>
      <Link href={HOME_HREF} className="underline" style={{ color: themeColor('accentAlt') }}>
        {NOT_FOUND_CTA_LABEL}
      </Link>
    </main>
  );
}
