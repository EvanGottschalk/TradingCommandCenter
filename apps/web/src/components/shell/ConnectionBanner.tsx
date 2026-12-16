'use client';

// Shown after several consecutive requests failed to reach the TCC server (Plans/6 §3.6). Polls
// keep backing off and the banner clears on the first request that gets through.
import { FETCH_STATE_TEXT } from '@tcc/config/ui_text';
import { useOffline } from '@/lib/poll';
import { themeColor } from '@/lib/theme-vars';

export function ConnectionBanner() {
  const offline = useOffline();
  if (!offline) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
    >
      <div
        className="mt-2 rounded px-3 py-1 text-xs shadow"
        style={{
          background: themeColor('surfaceRaised'),
          color: themeColor('warning'),
          border: `1px solid ${themeColor('warning')}`,
        }}
      >
        {FETCH_STATE_TEXT.offline}
      </div>
    </div>
  );
}
