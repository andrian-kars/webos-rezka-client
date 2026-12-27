import { create } from 'zustand';
import { api } from '../../api/client';
import type { Content, ContinueItem, Page, SaveProgress } from '../../api/types';
import { currentRequest, type ScreenRequest } from '../../app/request';
import { currentRoute, type Screen } from '../../app/router';
import { readStored, store } from '../../lib/storage';
import { errorText } from '../../lib/text';
import { noteBookmarks } from '../bookmarks/knownBookmarks';
import { currentStatus, onAccountChange } from '../session/sessionStore';

export type ShelfId = 'continue' | 'bookmarks' | 'new' | 'popular' | 'watching' | 'soon';
type Shelf = { items: (Content | ContinueItem)[]; isLoading: boolean; error: string };

const STORAGE_KEY = 'rezka.shelves';
const MINUTE = 60 * 1000;
const ACCOUNT_SHELVES: ShelfId[] = ['continue', 'bookmarks'];
const CATALOG_SHELVES: ShelfId[] = ['new', 'popular', 'watching', 'soon'];
/** They outlast the app. "New" does not: it comes with the page that confirms the account. */
const KEPT: ShelfId[] = ['popular', 'watching', 'soon'];

const emptyShelf = (): Shelf => ({ items: [], isLoading: false, error: '' });
const emptyShelves = (): Record<ShelfId, Shelf> => ({
  continue: emptyShelf(),
  bookmarks: emptyShelf(),
  new: emptyShelf(),
  popular: emptyShelf(),
  watching: emptyShelf(),
  soon: emptyShelf(),
});

export const useShelves = create(emptyShelves);
const shelves = useShelves.getState;
function setShelf(id: ShelfId, change: Partial<Shelf>) {
  useShelves.setState((state) => ({ [id]: { ...state[id], ...change } }));
}

const isAccountShelf = (id: ShelfId) => ACCOUNT_SHELVES.includes(id);
export const visibleShelves = (hasAccount: boolean) =>
  hasAccount ? [...ACCOUNT_SHELVES, ...CATALOG_SHELVES] : CATALOG_SHELVES;

/**
 * When each row was loaded. Going back to Home does not ask the site for all of them again: the
 * catalog changes slowly, bookmarks only here or on another device, and Continue watching after a
 * video, which makes it out of date at once.
 */
const loadedAt = new Map<ShelfId, number>();
const latest = new Map<ShelfId, number>();
const maxAge = (id: ShelfId) => (id === 'continue' ? 10 : id === 'bookmarks' ? 30 : 180) * MINUTE;

function isFresh(id: ShelfId) {
  const age = Date.now() - (loadedAt.get(id) ?? -Infinity);
  const hasContent = shelves()[id].items.length > 0 || isAccountShelf(id);
  return hasContent && age >= 0 && age < maxAge(id);
}

export function expireShelf(id: ShelfId) {
  loadedAt.delete(id);
}

function keepShelves() {
  const kept = KEPT.filter(isFresh).map((id) => ({
    id,
    at: loadedAt.get(id),
    items: shelves()[id].items,
  }));
  store(STORAGE_KEY, { mirror: currentStatus()?.mirror, shelves: kept });
}

const isContent = (item: Partial<Content> | null) =>
  typeof item?.id === 'string' && typeof item.url === 'string' && typeof item.title === 'string';

function takeKeptShelves(mirror: string) {
  type Kept = { id: ShelfId; at: number; items: Content[] };
  const saved = readStored(STORAGE_KEY) as { mirror?: string; shelves?: Kept[] } | null;
  if (saved?.mirror !== mirror || !Array.isArray(saved.shelves)) return;
  for (const { id, at, items } of saved.shelves) {
    if (!KEPT.includes(id) || !Number.isFinite(at)) continue;
    if (!Array.isArray(items) || !items.every(isContent)) continue;
    setShelf(id, { items });
    loadedAt.set(id, at);
    if (!isFresh(id)) setShelf(id, { items: [] });
  }
}

onAccountChange((mirror) => {
  useShelves.setState(emptyShelves());
  loadedAt.clear();
  latest.clear();
  takeKeptShelves(mirror);
});

function fetchShelf(id: ShelfId, signal: AbortSignal): Promise<Page<Content | ContinueItem>> {
  if (id === 'continue') return api.call('continueWatching', { page: 1 }, { signal });
  if (id === 'bookmarks') return api.call('bookmarks', { page: 1 }, { signal });
  return api.call('catalog', { sort: id, page: 1 }, { signal });
}

export async function loadShelf(id: ShelfId, request: ScreenRequest = currentRequest()) {
  const number = (latest.get(id) ?? 0) + 1;
  latest.set(id, number);
  const isCurrent = () => request.isCurrent() && latest.get(id) === number;
  loadedAt.delete(id);
  setShelf(id, { isLoading: true, error: '' });
  try {
    const result = await fetchShelf(id, request.signal);
    if (!isCurrent()) return;
    loadedAt.set(id, Date.now());
    setShelf(id, { items: result.items });
    if (KEPT.includes(id)) keepShelves();
    if (id === 'bookmarks') noteBookmarks(result.items, !result.hasMore);
  } catch (error) {
    if (isCurrent()) setShelf(id, { error: errorText(error) });
  } finally {
    if (isCurrent()) setShelf(id, { isLoading: false });
  }
}

export const homeScreen: Screen = {
  async load(request) {
    const stale = visibleShelves(!!currentStatus()?.account).filter((id) => !isFresh(id));
    await Promise.all(stale.map((id) => loadShelf(id, request)));
  },
};

/** After the TV was used for something else, only the rows of the account may have changed. */
export function refreshAccountShelves() {
  if (currentRoute().name !== 'home' || !currentStatus()?.account) return;
  for (const id of ACCOUNT_SHELVES) if (!isFresh(id)) void loadShelf(id);
}

/** Bookmarks changed on the site, so the row is loaded again, now or when Home is opened. */
export function refreshBookmarkShelf() {
  loadedAt.delete('bookmarks');
  if (currentRoute().name === 'home') void loadShelf('bookmarks');
  else setShelf('bookmarks', { items: [] });
}

/** Where a title was left, if it is being watched. */
export function watchedPosition(id: string) {
  return (shelves().continue.items as ContinueItem[]).find((item) => item.id === id)?.progress;
}

/** The row may stay as it is until Home opens again, and other lists look here for positions. */
export function noteWatchedPosition(value: SaveProgress) {
  if (!watchedPosition(value.id)) return;
  const items = (shelves().continue.items as ContinueItem[]).map((item) =>
    item.id === value.id ? { ...item, progress: { ...item.progress, ...value } } : item,
  );
  setShelf('continue', { items });
}

export const isInBookmarkShelf = (id: string) =>
  shelves().bookmarks.items.some((item) => item.id === id);
