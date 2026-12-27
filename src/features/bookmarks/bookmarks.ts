import { create } from 'zustand';
import { api } from '../../api/client';
import type { BookmarkList } from '../../api/types';
import { beginRequest, currentRequest } from '../../app/request';
import { currentRoute, forgetSnapshots, navigate, type Screen } from '../../app/router';
import { errorText } from '../../lib/text';
import { cardsScreen, changeList, forgetCards, loadCards } from '../browse/cards';
import { useDetails } from '../details/detailsStore';
import { refreshBookmarkShelf } from '../home/shelves';
import { accountVersion, onAccountChange } from '../session/sessionStore';
import { forgetUpdates } from '../updates/updates';
import { forgetKnownBookmarks, noteBookmark } from './knownBookmarks';

const LISTS_FRESH_MS = 10 * 60 * 1000;

type BookmarksState = {
  lists: BookmarkList[];
  listsError: string;
  /** The list that the Bookmarks screen opens with; an empty one stands for all bookmarks. */
  selected: string;
};
const none: BookmarksState = { lists: [], listsError: '', selected: '' };

export const useBookmarks = create<BookmarksState>(() => none);
const { getState: bookmarks, setState: setBookmarks } = useBookmarks;
let listsAt = 0;

onAccountChange(() => {
  listsAt = 0;
  setBookmarks(none);
});

export async function loadLists() {
  setBookmarks({ listsError: '' });
  if (Date.now() - listsAt < LISTS_FRESH_MS) return;
  const version = accountVersion();
  const { signal } = currentRequest();
  const isCurrent = () => version === accountVersion() && !signal.aborted;
  try {
    const lists = await api.call('bookmarkLists', {}, { signal });
    if (!isCurrent()) return;
    listsAt = Date.now();
    setBookmarks({ lists });
  } catch (error) {
    if (isCurrent()) setBookmarks({ listsError: errorText(error) });
  }
}

export function openBookmarks() {
  return navigate({ name: 'bookmarks', title: 'My bookmarks', list: bookmarks().selected });
}

export async function selectList(list: string) {
  setBookmarks({ selected: list });
  if (currentRoute().name === 'bookmarks') await changeList({ ...currentRoute(), list });
}

export const bookmarksScreen: Screen = {
  ...cardsScreen,
  async load(request) {
    await loadLists();
    if (request.isCurrent()) await cardsScreen.load?.(request);
  },
};

/** Bookmarks changed on the site, so everything kept about them is out of date. */
function forgetBookmarks() {
  forgetCards('bookmarks:');
  forgetSnapshots('bookmarks:');
  forgetUpdates();
  refreshBookmarkShelf();
}

/* Changes; each throws when the site did not make it. */

export async function createList(name: string): Promise<string> {
  const version = accountVersion();
  const { lists, id } = await api.call('createBookmarkList', { name });
  if (version === accountVersion()) setBookmarks({ lists, listsError: '' });
  return id;
}

export async function renameList(listId: string, name: string) {
  const version = accountVersion();
  const { lists } = await api.call('renameBookmarkList', { listId, name });
  if (version === accountVersion()) setBookmarks({ lists, listsError: '' });
}

export async function deleteList({ id: listId, name }: BookmarkList) {
  const version = accountVersion();
  const { lists } = await api.call('deleteBookmarkList', { listId, name });
  if (version !== accountVersion()) return;
  setBookmarks({ lists, listsError: '', selected: '' });
  forgetBookmarks();
  forgetKnownBookmarks();
}

export async function setBookmark(id: string, listId: string, added: boolean) {
  const version = accountVersion();
  await api.call('setBookmark', { id, listId, added });
  if (version !== accountVersion()) return;
  forgetBookmarks();
  listsAt = 0;
  noteBookmark(id, added);
  if (useDetails.getState().details?.id === id) {
    useDetails.setState({ isBookmarked: added ? true : undefined });
  }
  if (currentRoute().name === 'bookmarks') void loadCards(beginRequest());
}
