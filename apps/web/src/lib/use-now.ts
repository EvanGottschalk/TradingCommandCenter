'use client';
import { useEffect, useState } from 'react';

const TICK_MS = 1000;

/** Current time, re-rendering every second (for "updated 12s ago" and countdowns). */
export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(id);
  }, []);
  return now;
}
