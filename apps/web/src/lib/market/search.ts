'use client';

import { useEffect, useState } from 'react';
import { API_ROUTES } from '@tcc/config/api_routes';
import { PRICE_CHART } from '@tcc/config/ui_config';

export interface AssetSearchResult {
  symbol: string;
  name: string;
  assetClass: string;
  venue: string;
}

interface SearchState {
  query: string;
  results: AssetSearchResult[];
  equitiesUnavailable: boolean;
}

/** Debounced provider symbol search. `pending` is true until results for `query` arrive. */
export function useAssetSearch(query: string, enabled: boolean) {
  const q = query.trim();
  const [state, setState] = useState<SearchState>({
    query: '',
    results: [],
    equitiesUnavailable: false,
  });

  useEffect(() => {
    if (!enabled || !q) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      fetch(`${API_ROUTES.assetSearch}?q=${encodeURIComponent(q)}`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { results: [], equitiesUnavailable: false }))
        .then((body: { results?: AssetSearchResult[]; equitiesUnavailable?: boolean }) =>
          setState({
            query: q,
            results: body.results ?? [],
            equitiesUnavailable: !!body.equitiesUnavailable,
          }),
        )
        .catch(() => {
          if (!ctrl.signal.aborted) setState({ query: q, results: [], equitiesUnavailable: false });
        });
    }, PRICE_CHART.searchDebounceMs);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, enabled]);

  const current = enabled && q && state.query === q;
  return {
    results: current ? state.results : [],
    equitiesUnavailable: state.equitiesUnavailable,
    pending: enabled && !!q && state.query !== q,
  };
}
