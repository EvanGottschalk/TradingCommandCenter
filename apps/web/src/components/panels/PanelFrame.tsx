'use client';

// dockview content component for every panel: header (subject / timeframe / link / menu) + body.
import { useEffect, useState } from 'react';
import type { IDockviewPanelProps } from 'dockview-react';
import type { PanelParams } from '@/lib/workspace/types';
import { themeColor } from '@/lib/theme-vars';
import { PanelHeader } from './PanelHeader';
import { PanelBody } from './registry';

export function PanelFrame(props: IDockviewPanelProps<PanelParams>) {
  const { api, containerApi } = props;
  const [params, setParams] = useState<PanelParams>(props.params);

  // Re-render when params change (link-color updates, subject/timeframe edits).
  useEffect(() => {
    const d = api.onDidParametersChange((p) => setParams(p as PanelParams));
    return () => d.dispose();
  }, [api]);

  const panel = containerApi.getPanel(api.id);
  if (!panel || !params?.type) return null;

  return (
    <div
      data-tcc-panel-id={api.id}
      className="flex h-full flex-col"
      style={{ background: themeColor('surface'), color: themeColor('text') }}
    >
      <PanelHeader panel={panel} containerApi={containerApi} params={params} />
      <div className="min-h-0 flex-1 overflow-auto">
        <PanelBody panelId={api.id} params={params} />
      </div>
    </div>
  );
}
