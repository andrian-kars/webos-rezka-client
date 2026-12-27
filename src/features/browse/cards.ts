import { create } from 'zustand';
import { api } from '../../api/client';
import type { Content, Page } from '../../api/types';
import { beginRequest, currentRequest, type ScreenRequest, useScreen } from '../../app/request';
import { currentRoute, getScroller, replaceRoute, type Screen } from '../../app/router';
import { type Route, routeKey, type RouteName } from '../../app/routes';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { noteBookmarks } from '../bookmarks/knownBookmarks';
import { isFiltering, useSearch } from '../search/searchStore';
import { onAccountChange } from '../session/sessionStore';
import { topFilmsPage } from './topFilms';

/** A long list keeps every card, so it has to end somewhere. */
export const MAX_CARDS = 1000;
/** Whole pages can be empty, as Russian titles are left out. */
const MAX_EMPTY_PAGES = 3;
const MAX_CACHED = 8;
const LISTS: RouteName[] = ['catalog', 'collections', 'search', 'bookmarks', 'continue'];

type CardsState = {
  cards: Content[];
  page: number;
  hasMore: boolean;
  /** Several pages in a row had nothing to show, so the viewer decides whether to look further. */
  isStoppedEarly: boolean;
  isMoreFailed: boolean;
};
const none: CardsState = {
  cards: [],
  page: 1,
  hasMore: false,
  isStoppedEarly: false,
  isMoreFailed: false,
};

export const useCards = create<CardsState>(() => none);
const cache = new Map<string, Page>();
let emptyPages = 0;

onAccountChange(() => {
  cache.clear();
  useCards.setState(none);
});

export function forgetCards(prefix: string) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
}

export function clearCards() {
  emptyPages = 0;
  useCards.setState(none);
}

/** Shows a list that was loaded before. False when it has to be loaded. */
export function showCached(key = routeKey(currentRoute())): boolean {
  clearCards();
  const cached = cache.get(key);
  if (cached) {
    const { items: cards, page, hasMore } = cached;
    useCards.setState({ cards, page, hasMore });
  }
  return cached !== undefined;
}

function fetchPage(route: Route, page: number, signal: AbortSignal): Promise<Page> {
  switch (route.name) {
    case 'search':
      return api.call('search', { query: useSearch.getState().searched, page }, { signal });
    case 'bookmarks':
      return api.call('bookmarks', { listId: route.list || undefined, page }, { signal });
    case 'continue':
      return api.call('continueWatching', { page }, { signal });
    case 'collections':
      return api.call('collections', { page }, { signal });
    default: {
      const { collection, category, genre, year, sort = 'new' } = route;
      if (sort === 'imdb') return topFilmsPage(page, signal);
      const place = collection ? { collection } : { category };
      const filters = { ...(genre ? { genre } : {}), ...(year ? { year } : {}) };
      return api.call('catalog', { ...place, ...filters, page, sort }, { signal });
    }
  }
}

function addPage(route: Route, result: Page, before: Content[], isMore: boolean) {
  const known = new Set(before.map((item) => item.id));
  const added = result.items
    .filter((item) => !known.has(item.id))
    .slice(0, MAX_CARDS - before.length);
  const cards = [...before, ...added];
  const hasMore = result.hasMore && cards.length < MAX_CARDS;
  if (added.length) emptyPages = 0;
  else emptyPages = isMore ? emptyPages + 1 : 1;
  const isStoppedEarly = hasMore && emptyPages >= MAX_EMPTY_PAGES;
  useCards.setState({
    cards,
    page: result.page,
    hasMore: hasMore && !isStoppedEarly,
    isStoppedEarly,
  });
  if (route.name === 'bookmarks') noteBookmarks(cards, route.list ? undefined : !result.hasMore);
  // Continue watching changes with every film watched.
  if (route.name === 'continue') return;
  cache.set(routeKey(route), { ...result, items: cards, hasMore });
  if (cache.size > MAX_CACHED) cache.delete([...cache.keys()][0]);
}

export async function loadCards(request: ScreenRequest, isMore = false) {
  const { cards, page, hasMore } = useCards.getState();
  const { isLoading } = useScreen.getState();
  if (isMore && (isLoading || !hasMore || cards.length >= MAX_CARDS)) return;
  const route = currentRoute();
  if (!isMore) emptyPages = 0;
  useScreen.setState({ isLoading: true, error: '' });
  useCards.setState({ isMoreFailed: false });
  try {
    const result = await fetchPage(route, isMore ? page + 1 : 1, request.signal);
    if (!request.isCurrent()) return;
    addPage(route, result, isMore ? cards : [], isMore);
    useScreen.setState({ isLoading: false });
    void afterRender().then(loadMoreIfNeeded);
  } catch (error) {
    if (!request.isCurrent()) return;
    useScreen.setState({ isLoading: false, error: errorText(error) });
    useCards.setState({ isMoreFailed: isMore });
    if (!isMore) return;
    await afterRender();
    getScroller()?.querySelector('.pagination-error')?.scrollIntoView({ block: 'nearest' });
  }
}

/** Loads the next page well before the viewer reaches the end of the list. */
export function loadMoreIfNeeded() {
  const view = getScroller();
  // A filtered list may stay short however much is loaded, so there the viewer asks for more.
  if (!view || isFiltering() || !LISTS.includes(currentRoute().name)) return;
  if (useScreen.getState().error) return;
  const left = view.scrollHeight - view.scrollTop - view.clientHeight;
  if (left <= view.clientHeight * 0.6) loadMore();
}

export function loadMore() {
  void loadCards(currentRequest(), true);
}

export function lookFurther() {
  emptyPages = 0;
  useCards.setState({ isStoppedEarly: false, hasMore: true });
  loadMore();
}

export function retryCards() {
  if (!useCards.getState().isMoreFailed) {
    void loadCards(beginRequest());
    return;
  }
  // The button goes away, so the focus returns to the list it belongs to.
  getScroller()
    ?.querySelector<HTMLElement>('.poster-grid .poster-card:last-child')
    ?.focus({ preventScroll: true });
  loadMore();
}

/** Changes the filters or the list on the open screen. */
export async function changeList(route: Route) {
  if (routeKey(route) === routeKey(currentRoute())) return;
  replaceRoute(route);
  const request = beginRequest();
  useScreen.setState({ isLoading: false, error: '' });
  if (!showCached()) {
    await loadCards(request);
    return;
  }
  await afterRender();
  loadMoreIfNeeded();
}

export const cardsScreen: Screen = {
  prepare() {
    useScreen.setState({ isLoading: !showCached() });
  },
  async load(request) {
    // `prepare` found them, or has marked the screen as loading.
    if (useScreen.getState().isLoading) await loadCards(request);
  },
  settled: loadMoreIfNeeded,
};

export const catalogScreen: Screen = {
  ...cardsScreen,
  // A catalog opens on its titles; its filters are one step up.
  opensAt: '.error-box button,.poster-grid .poster-card',
};
