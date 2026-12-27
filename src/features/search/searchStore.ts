import { create } from 'zustand';
import type { Content } from '../../api/types';
import { currentRoute } from '../../app/router';
import { type Facet, facetNames, noFilters } from './facets';

type SearchState = {
  query: string;
  /** What the results on the screen were found by. */
  searched: string;
  suggestions: Content[];
  history: string[];
  filters: Record<Facet, string>;
};

export const useSearch = create<SearchState>(() => ({
  query: '',
  searched: '',
  suggestions: [],
  history: [],
  filters: noFilters,
}));

export const isFiltering = () =>
  currentRoute().name === 'search' &&
  facetNames.some((name) => useSearch.getState().filters[name] !== '');
