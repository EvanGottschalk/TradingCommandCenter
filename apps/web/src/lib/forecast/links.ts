'use client';
// How Forecast panels talk to linked panels (Plans/5 §5): each publishes its levels and stop
// suggestions per link color; Price Charts on that color draw the levels and, while a Forecast
// panel is picking, send the clicked price back; Risk / Sizers offer the stops.
import { create } from 'zustand';
import type { LinkColorId } from '@tcc/config/link_colors';

export type LevelSlot = 'lower' | 'upper' | 'target';

export interface PublishedForecast {
  color: LinkColorId;
  symbol: string;
  levels: { slot: LevelSlot; price: number }[];
  /** Terminal price quantiles at the horizon (for a sizer's stop). */
  stops: { low: number; high: number; lowQ: number; highQ: number } | null;
}

interface ForecastLinkState {
  published: Record<string, PublishedForecast>;
  publish: (panelId: string, entry: PublishedForecast | null) => void;
  /** A Forecast panel waiting for a click on a linked chart. */
  pick: { panelId: string; color: LinkColorId; symbol: string; slot: LevelSlot } | null;
  setPick: (pick: ForecastLinkState['pick']) => void;
  /** The last picked price, for the panel that asked (seq makes repeats distinct). */
  picked: { panelId: string; slot: LevelSlot; price: number; seq: number } | null;
  deliver: (price: number) => void;
}

export const useForecastLinks = create<ForecastLinkState>((set, get) => ({
  published: {},
  publish: (panelId, entry) =>
    set((s) => {
      const next = { ...s.published };
      if (entry) next[panelId] = entry;
      else delete next[panelId];
      return { published: next };
    }),
  pick: null,
  setPick: (pick) => set({ pick }),
  picked: null,
  deliver: (price) => {
    const pick = get().pick;
    if (!pick) return;
    set({
      pick: null,
      picked: {
        panelId: pick.panelId,
        slot: pick.slot,
        price,
        seq: (get().picked?.seq ?? 0) + 1,
      },
    });
  },
}));

/** Forecasts published on a color for a symbol (for charts and sizers). */
export function forecastsFor(
  published: Record<string, PublishedForecast>,
  color: LinkColorId | null,
  symbol: string,
): PublishedForecast[] {
  if (!color) return [];
  return Object.values(published).filter((p) => p.color === color && p.symbol === symbol);
}
