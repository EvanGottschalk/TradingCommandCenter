'use client';

// dockview tab: icon, title, subject, close. Middle-click closes (like Premiere/browsers).
import { useEffect, useState } from 'react';
import type { IDockviewPanelHeaderProps } from 'dockview-react';
import { LINK_COLORS } from '@tcc/config/link_colors';
import { PANEL_TYPES } from '@tcc/config/panels';
import { PANEL_CHROME } from '@tcc/config/ui_config';
import { PANEL_CHROME_TEXT } from '@tcc/config/ui_text';
import { subjectLabel } from '@/lib/workspace/subject';
import type { PanelParams } from '@/lib/workspace/types';
import { Icon } from '../ui/icons';

export function PanelTab(props: IDockviewPanelHeaderProps<PanelParams>) {
  const { api } = props;
  const [params, setParams] = useState<PanelParams>(props.params);
  useEffect(() => {
    const d = api.onDidParametersChange((p) => setParams(p as PanelParams));
    return () => d.dispose();
  }, [api]);

  if (!params?.type) return null;
  const type = PANEL_TYPES[params.type];
  const link = LINK_COLORS.find((c) => c.id === params.linkColor);

  return (
    <div
      className="tcc-tab flex h-full items-center gap-1.5 pr-1 pl-2"
      style={{ boxShadow: link ? `inset 0 2px 0 ${link.color}` : undefined }}
      onAuxClick={(e) => {
        if (e.button === 1) api.close();
      }}
    >
      <Icon name={type.icon} size={PANEL_CHROME.tabIconSize} />
      <span className="truncate">{type.title}</span>
      {type.subjectChip && (
        <span className="tcc-tab-subject truncate">{subjectLabel(params.subject)}</span>
      )}
      <button
        type="button"
        className="tcc-tab-close ml-0.5 rounded p-0.5"
        aria-label={PANEL_CHROME_TEXT.closeTab}
        title={PANEL_CHROME_TEXT.closeTab}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          api.close();
        }}
      >
        <Icon name="close" size={10} />
      </button>
    </div>
  );
}
