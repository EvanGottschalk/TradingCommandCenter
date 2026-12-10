import { LOADING_LABEL } from '@tcc/config/site_metadata';
import { themeColor, themeFont } from '@/lib/theme-vars';

export default function Loading() {
  return (
    <main className="flex min-h-full items-center justify-center p-8">
      <p
        className="animate-pulse text-sm tracking-[0.3em] uppercase"
        style={{ color: themeColor('textMuted'), fontFamily: themeFont('data') }}
      >
        {LOADING_LABEL}
      </p>
    </main>
  );
}
