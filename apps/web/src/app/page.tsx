// Temporary Phase 0 placeholder; replaced by the app shell + Analysis workspace in Phase 1.
import { HOME_PLACEHOLDER } from '@tcc/config/ui_text';
import { scoreBand, signedToScore } from '@tcc/core';
import { SCORE_SCALE } from '@tcc/config/scoring';
import { themeColor, themeFont } from '@/lib/theme-vars';

export default function HomePage() {
  // Smoke test that the web app can use @tcc/core + @tcc/config.
  const neutral = scoreBand(signedToScore(0));

  return (
    <main className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
      <h1 className="text-3xl tracking-[0.3em] uppercase" style={{ color: themeColor('accent') }}>
        {HOME_PLACEHOLDER.heading}
      </h1>
      <p style={{ color: themeColor('textMuted') }}>{HOME_PLACEHOLDER.subheading}</p>
      <p
        className="text-sm"
        style={{ color: themeColor('textMuted'), fontFamily: themeFont('data') }}
      >
        {SCORE_SCALE.neutral} · {neutral.label}
      </p>
      <a
        href={HOME_PLACEHOLDER.healthHref}
        className="text-sm underline"
        style={{ color: themeColor('accentAlt') }}
      >
        {HOME_PLACEHOLDER.healthLinkLabel}
      </a>
    </main>
  );
}
