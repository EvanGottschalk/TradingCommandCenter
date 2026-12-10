'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import {
  ERROR_HOME_LABEL,
  ERROR_MESSAGE,
  ERROR_RETRY_LABEL,
  ERROR_SHOW_DETAILS_IN_DEV,
  ERROR_TITLE,
  HOME_HREF,
} from '@tcc/config/site_metadata';
import { themeColor, themeFont } from '@/lib/theme-vars';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const showDetails = ERROR_SHOW_DETAILS_IN_DEV && process.env.NODE_ENV !== 'production';

  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-2xl" style={{ color: themeColor('danger') }}>
        {ERROR_TITLE}
      </h1>
      <p style={{ color: themeColor('textMuted') }}>{ERROR_MESSAGE}</p>
      {showDetails && (
        <pre
          className="max-w-2xl overflow-auto text-left text-xs"
          style={{ color: themeColor('textMuted'), fontFamily: themeFont('data') }}
        >
          {error.message}
        </pre>
      )}
      <div className="flex gap-4">
        <button
          type="button"
          onClick={reset}
          className="underline"
          style={{ color: themeColor('accent') }}
        >
          {ERROR_RETRY_LABEL}
        </button>
        <Link href={HOME_HREF} className="underline" style={{ color: themeColor('accentAlt') }}>
          {ERROR_HOME_LABEL}
        </Link>
      </div>
    </main>
  );
}
