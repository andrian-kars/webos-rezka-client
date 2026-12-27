import type { Content } from '../../api/types';
import { onAccountChange } from '../session/sessionStore';

/**
 * Which titles are bookmarked, as far as the lists that were loaded tell. The site does not say it
 * on a title's own page.
 */
const known = new Set<string>();
/** Whether all bookmarks were seen, so that any other title is certainly not one. */
let isComplete = false;

export function forgetKnownBookmarks() {
  known.clear();
  isComplete = false;
}
onAccountChange(forgetKnownBookmarks);

/** Notes the titles of a list. `isAll` when it held every bookmark there is. */
export function noteBookmarks(items: Content[], isAll?: boolean) {
  if (isAll !== undefined) isComplete = isAll;
  if (isAll) known.clear();
  for (const item of items) known.add(item.id);
}

export function noteBookmark(id: string, isAdded: boolean) {
  if (isAdded) {
    known.add(id);
    return;
  }
  // It may still be in another list.
  known.delete(id);
  isComplete = false;
}

/** Undefined when it cannot be told. */
export const isBookmarked = (id: string): boolean | undefined =>
  known.has(id) ? true : isComplete ? false : undefined;
