'use client';
import { useCallback } from 'react';
import { publishToColor } from './link-bus';
import { useWorkspaceStore } from './store';
import type { PanelParams, Subject } from './types';

/**
 * Send a subject (clicked heatmap cell, screener row…) to every panel on this panel's link color.
 * Null when the panel has no link color (nothing to send to).
 */
export function useSendSubject(params: PanelParams): ((subject: Subject) => void) | null {
  const api = useWorkspaceStore((s) => s.api);
  const color = params.linkColor;
  const send = useCallback(
    (subject: Subject) => {
      if (api && color) publishToColor(api, color, subject);
    },
    [api, color],
  );
  return color ? send : null;
}
