'use client';

import { useEffect, useState, type RefObject } from 'react';

/** Live size of an element; width/height 0 while hidden (background tab, behind a maximized panel). */
export function useElementSize(ref: RefObject<HTMLElement | null>): {
  width: number;
  height: number;
  visible: boolean;
} {
  const [size, setSize] = useState({ width: 0, height: 0, visible: true });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const { width, height } = entry.contentRect;
      setSize({ width, height, visible: width > 0 && height > 0 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}
