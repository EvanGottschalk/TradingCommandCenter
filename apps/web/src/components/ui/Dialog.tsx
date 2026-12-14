'use client';

import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { themeColor } from '@/lib/theme-vars';
import { Icon } from './icons';

export function Dialog({
  open,
  onClose,
  title,
  width = 480,
  children,
  closeLabel,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  width?: number;
  children: ReactNode;
  closeLabel: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Escape while recording a shortcut cancels the recording, not the dialog.
      const recording = (e.target as HTMLElement | null)?.closest?.('[data-tcc-capture-keys]');
      if (e.key === 'Escape' && !recording) {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[3000] flex items-start justify-center pt-[12vh]"
      style={{ background: themeColor('overlay') }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[76vh] flex-col rounded-lg border"
        style={{
          width,
          maxWidth: '94vw',
          background: themeColor('surfaceRaised'),
          borderColor: themeColor('borderStrong'),
          boxShadow: `0 24px 64px ${themeColor('shadow')}`,
        }}
      >
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: themeColor('border') }}
        >
          <h2
            className="text-sm tracking-[0.12em] uppercase"
            style={{ color: themeColor('accent') }}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="tcc-icon-button rounded p-1"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4 text-sm">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
