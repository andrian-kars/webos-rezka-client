import type { Content, ContinueItem } from '../../api/types';
import { currentRoute, navigate } from '../../app/router';
import { knownOnSite } from '../browse/topFilms';
import { isBookmarked } from '../bookmarks/knownBookmarks';
import { isInBookmarkShelf, watchedPosition } from '../home/shelves';
import { noDetails, useDetails } from './detailsStore';

/** What a title's page can show and choose before it is loaded. */
export function introduce(item: Content | ContinueItem, isKnown = false) {
  const { id, url, title, type, meta, status } = item;
  useDetails.setState({
    ...noDetails,
    summary: { id, url, title, type, meta, status },
    // From any list, a title that is being watched opens where it was left.
    resumeFrom: 'progress' in item ? item.progress : watchedPosition(id),
    isBookmarked: isKnown || isInBookmarkShelf(id) || isBookmarked(id),
  });
}

/** Opens a title's page, or a collection's list. */
export async function openContent(item: Content | ContinueItem) {
  const { id, url, title, type, imdb } = item;
  if (type === 'collection') {
    await navigate({ name: 'catalog', title, collection: id });
    return;
  }
  const isKnown = currentRoute().name === 'bookmarks';
  // The IMDb list does not know the site's addresses.
  const found = url || !imdb ? item : knownOnSite(imdb);
  await navigate({ name: 'details', title, ...(found ? { url: found.url } : { imdb }) }, () => {
    introduce(found ?? item, isKnown);
  });
}
