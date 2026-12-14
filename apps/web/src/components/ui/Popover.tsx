'use client';

// Anchored popover rendered into the anchor's own document (so menus work inside popped-out
// panel windows). Closes on outside click and Escape.
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { MENUS } from '@tcc/config/ui_config';
import { themeColor } from '@/lib/theme-vars';

export function Popover({
  anchorRef,
  open,
  onClose,
  width = MENUS.width,
  align = 'start',
  children,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  width?: number;
  align?: 'start' | 'end';
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Anchor element + position, measured after layout (refs aren't read during render).
  const [placement, setPlacement] = useState<{
    top: number;
    left: number;
    anchor: HTMLElement;
  } | null>(null);

  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!open || !anchor) return;
    const win = anchor.ownerDocument.defaultView ?? window;
    const r = anchor.getBoundingClientRect();
    let left = align === 'end' ? r.right - width : r.left;
    left = Math.max(4, Math.min(left, win.innerWidth - width - 4));
    setPlacement({ top: r.bottom + 4, left, anchor });
  }, [open, anchorRef, width, align]);

  useEffect(() => {
    if (!open || !anchorRef.current) return;
    const doc = anchorRef.current.ownerDocument;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || anchorRef.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    doc.addEventListener('mousedown', onDown, true);
    doc.addEventListener('keydown', onKey, true);
    return () => {
      doc.removeEventListener('mousedown', onDown, true);
      doc.removeEventListener('keydown', onKey, true);
    };
  }, [open, anchorRef, onClose]);

  if (!open || !placement) return null;
  return createPortal(
    <div
      ref={panelRef}
      role="menu"
      className="fixed z-[2000] overflow-hidden rounded-md border py-1 text-xs"
      style={{
        top: placement.top,
        left: placement.left,
        width,
        maxHeight: '70vh',
        overflowY: 'auto',
        background: themeColor('surfaceRaised'),
        borderColor: themeColor('borderStrong'),
        color: themeColor('text'),
        boxShadow: `0 12px 32px ${themeColor('shadow')}`,
      }}
    >
      {children}
    </div>,
    placement.anchor.ownerDocument.body,
  );
}

export function MenuItem({
  label,
  onSelect,
  hint,
  checked,
  disabled,
  icon,
  swatch,
}: {
  label: string;
  onSelect: () => void;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  icon?: ReactNode;
  swatch?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onSelect}
      className="tcc-menu-item flex w-full items-center gap-2 px-3 text-left disabled:opacity-40"
      style={{ minHeight: MENUS.itemHeight }}
    >
      <span className="flex w-3.5 shrink-0 justify-center" style={{ color: themeColor('accent') }}>
        {checked ? '✓' : null}
      </span>
      {swatch && (
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: swatch }} />
      )}
      {icon}
      <span className="flex-1 truncate">{label}</span>
      {hint && (
        <span className="shrink-0" style={{ color: themeColor('textFaint') }}>
          {hint}
        </span>
      )}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="my-1 h-px" style={{ background: themeColor('border') }} />;
}

export function MenuHeading({ children }: { children: ReactNode }) {
  return (
    <div
      className="px-3 pt-2 pb-1 text-[10px] tracking-[0.15em] uppercase"
      style={{ color: themeColor('textFaint') }}
    >
      {children}
    </div>
  );
}
