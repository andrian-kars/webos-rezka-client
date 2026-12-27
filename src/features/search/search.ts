import { api } from '../../api/client';
import type { Content } from '../../api/types';
import { beginRequest, useScreen } from '../../app/request';
import { currentRoute, type Screen } from '../../app/router';
import { afterRender } from '../../lib/afterRender';
import { readStored, removeStored, store } from '../../lib/storage';
import { clearCards, loadCards, loadMoreIfNeeded, showCached } from '../browse/cards';
import { openContent } from '../details/open';
import { onAccountChange, useSession } from '../session/sessionStore';
import { type Facet, noFilters } from './facets';
import { useSearch } from './searchStore';

const MAX_HISTORY = 6;
const MAX_LENGTH = 100;
const { getState: search, setState: setSearch } = useSearch;

let suggestTimer: ReturnType<typeof setTimeout> | undefined;

/* History, which each account and mirror has of its own. */

function historyKey() {
  const { status, mirror } = useSession.getState();
  const place = encodeURIComponent(status?.mirror ?? (mirror || 'default'));
  return `rezka.search-history.${place}.${encodeURIComponent(status?.account?.id ?? 'guest')}`;
}

function readHistory(): string[] {
  const saved = readStored(historyKey());
  if (!Array.isArray(saved)) return [];
  const terms = saved
    .filter((value): value is string => typeof value === 'string')
    .map((value) => value.trim())
    .filter((value) => value.length > 0 && value.length <= MAX_LENGTH);
  return [...new Set(terms)].slice(0, MAX_HISTORY);
}

function remember(value: string) {
  const term = value.trim();
  if (!term || term.length > MAX_LENGTH) return;
  const others = search().history.filter(
    (item) => item.toLocaleLowerCase() !== term.toLocaleLowerCase(),
  );
  const history = [term, ...others].slice(0, MAX_HISTORY);
  setSearch({ history });
  store(historyKey(), history);
}

export async function clearHistory() {
  setSearch({ history: [] });
  removeStored(historyKey());
  await afterRender();
  document.querySelector<HTMLElement>('#search-query')?.focus({ preventScroll: true });
}

onAccountChange(() => {
  clearTimeout(suggestTimer);
  setSearch({ query: '', searched: '', suggestions: [], filters: noFilters });
});
// The status is set after the reset, and the history belongs to it.
useSession.subscribe((state, before) => {
  if (state.status !== before.status) setSearch({ history: readHistory() });
});

/* Searching */

/** Drops the results, which no longer belong to what is typed. */
function clearResults() {
  clearTimeout(suggestTimer);
  clearCards();
  useScreen.setState({ isLoading: false, error: '' });
  setSearch({ searched: '', filters: noFilters });
}

async function runSearch(request = beginRequest()) {
  clearResults();
  const searched = search().query.trim();
  setSearch({ searched, suggestions: [] });
  if (searched) await loadCards(request);
}

export function submitSearch() {
  remember(search().query);
  void runSearch();
}

export function repeatSearch(query: string) {
  setSearch({ query });
  submitSearch();
}

async function suggest() {
  const request = beginRequest();
  let suggestions: Content[] = [];
  try {
    const params = { query: search().query.trim() };
    suggestions = (await api.call('suggest', params, { signal: request.signal })).items;
  } catch {
    // Find still works, and says what is wrong.
  }
  if (request.isCurrent()) setSearch({ suggestions });
}

/** Typing only asks for suggestions; the full search waits for Find. */
export function typeQuery(query: string) {
  beginRequest();
  clearResults();
  setSearch({ query });
  if (query.trim().length < 2) {
    setSearch({ suggestions: [] });
    return;
  }
  suggestTimer = setTimeout(() => {
    if (currentRoute().name === 'search') void suggest();
  }, 500);
}

export function openSuggestion(item: Content) {
  // The original name finds it again, whatever language it was shown in.
  remember(item.originalTitle?.split(' / ')[0] ?? item.title);
  void openContent(item);
}

export function filterResults(name: Facet, value: string) {
  setSearch(({ filters }) => ({ filters: { ...filters, [name]: value } }));
  void afterRender().then(loadMoreIfNeeded);
}

export const searchScreen: Screen = {
  focusesFirst: true,
  prepare() {
    const { searched, query } = search();
    if (!searched || searched !== query.trim() || !showCached()) clearCards();
  },
  async load(request) {
    const { searched, query, suggestions } = search();
    const isShown = searched !== '' && searched === query.trim() && showCached();
    if (!isShown && !suggestions.length && query.trim()) await runSearch(request);
  },
  settled: loadMoreIfNeeded,
};
