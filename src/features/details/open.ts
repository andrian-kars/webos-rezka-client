import type { Content, ContinueItem } from '../../api/types';
import { currentRoute, navigate } from '../../app/router';
import { isBookmarked } from '../bookmarks/knownBookmarks';
import { isInBookmarkShelf, watchedPosition } from '../home/shelves';
import { noDetails, useDetails } from './detailsStore';

/** Opens a title's page, or a collection's list. */
export async function openContent(item: Content | ContinueItem) {
  const { id, url, title, type, meta, status } = item;
  if (type === 'collection') {
    await navigate({ name: 'catalog', title, collection: id });
    return;
  }
  const isKnown = currentRoute().name === 'bookmarks' || isInBookmarkShelf(id);
  await navigate({ name: 'details', title, url }, () => {
    useDetails.setState({
      ...noDetails,
      summary: { id, url, title, type, meta, status },
      // From any list, a title that is being watched opens where it was left.
      resumeFrom: 'progress' in item ? item.progress : watchedPosition(id),
      isBookmarked: isKnown || isBookmarked(id),
    });
  });
}
