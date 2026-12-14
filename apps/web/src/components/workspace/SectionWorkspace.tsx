'use client';

import { useEffect, useSyncExternalStore } from 'react';
import type { WorkspaceSectionId } from '@tcc/config/navigation';
import { MOBILE_BREAKPOINT_PX } from '@tcc/config/ui_config';
import { useWorkspaceStore } from '@/lib/workspace/store';
import { DockArea } from './DockArea';
import { MobileWorkspace } from './MobileWorkspace';
import { TopBar } from './TopBar';

function useIsMobile() {
  const query = `(max-width: ${MOBILE_BREAKPOINT_PX}px)`;
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** A section's body: top bar + dockable panel workspace (or the mobile fallback). */
export function SectionWorkspace({ section }: { section: WorkspaceSectionId }) {
  const init = useWorkspaceStore((s) => s.init);
  const status = useWorkspaceStore((s) => s.status);
  const isMobile = useIsMobile();

  useEffect(() => {
    void init(section);
  }, [init, section]);

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <TopBar />
      <div className="relative min-h-0 flex-1">
        {isMobile ? status === 'ready' && <MobileWorkspace /> : <DockArea />}
      </div>
    </div>
  );
}
