'use client';

import { PANEL_TYPES } from '@tcc/config/panels';
import { TIMEFRAMES } from '@tcc/config/timeframes';
import { PANEL_CHROME_TEXT } from '@tcc/config/ui_text';
import { subjectLabel } from '@/lib/workspace/subject';
import type { PanelParams } from '@/lib/workspace/types';
import { themeColor, themeFont } from '@/lib/theme-vars';
import { Icon } from '../ui/icons';

/** Stand-in content for panel types whose real content arrives in a later phase. */
export function PlaceholderBody({ params }: { params: PanelParams }) {
  const type = PANEL_TYPES[params.type];
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-4 text-center">
      <div
        style={{
          color: themeColor('accent'),
          filter: `drop-shadow(0 0 8px ${themeColor('accentSoft')})`,
        }}
      >
        <Icon name={type.icon} size={28} />
      </div>
      <div className="text-sm tracking-[0.12em] uppercase" style={{ color: themeColor('text') }}>
        {type.title}
      </div>
      <div
        className="flex flex-wrap justify-center gap-2 text-[11px]"
        style={{ fontFamily: themeFont('data'), color: themeColor('textMuted') }}
      >
        {type.subjectChip && <span>{subjectLabel(params.subject)}</span>}
        {type.usesTimeframe && <span>· {TIMEFRAMES[params.timeframe].label}</span>}
      </div>
      <p className="max-w-xs text-xs leading-relaxed" style={{ color: themeColor('textMuted') }}>
        {type.description}
      </p>
      <div
        className="rounded border px-2 py-1 text-[10px] tracking-[0.15em] uppercase"
        style={{ borderColor: themeColor('border'), color: themeColor('textFaint') }}
        title={PANEL_CHROME_TEXT.placeholderBody}
      >
        {PANEL_CHROME_TEXT.placeholderTitle} {type.buildPhase}
      </div>
    </div>
  );
}
