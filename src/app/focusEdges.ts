import { type Direction, focusFirst, focusItem, isFocusable } from '../focus';
import { currentRoute, focusContent, getScroller } from './router';

/** What had the focus on the page before it went to the menu. */
let lastContent: HTMLElement | null = null;

const menuItem = () => {
  const menu = document.querySelector('.sidebar');
  return (
    menu?.querySelector<HTMLElement>('.active') ??
    menu?.querySelector<HTMLElement>('[data-nav-id="nav-home"]') ??
    undefined
  );
};

/** The menu lies to the left of the page. On Home it is one step up from the top as well. */
export function onEdge(active: HTMLElement, direction: Direction): HTMLElement | undefined {
  const content = getScroller();
  if (content?.contains(active)) {
    const leads = direction === 'left' || (direction === 'up' && currentRoute().name === 'home');
    if (!leads) return undefined;
    lastContent = active;
    return menuItem();
  }
  if (direction !== 'right' || !content || !active.closest('.sidebar')) return undefined;
  if (lastContent && content.contains(lastContent) && isFocusable(lastContent)) return lastContent;
  focusContent();
  return undefined;
}

/** What had the focus is gone, as while a page loads. */
export function onLost() {
  const content = getScroller();
  if (!content) {
    focusFirst();
    return;
  }
  focusContent();
  const menu = menuItem();
  if (!content.contains(document.activeElement) && menu) focusItem(menu);
}
