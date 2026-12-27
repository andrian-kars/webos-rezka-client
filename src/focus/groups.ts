/**
 * How the remote moves is described by the page itself, not by a list of class names:
 *
 * - `data-focus="row"`: Left and Right go through the items; Up and Down leave the row.
 * - `data-focus="list"`: Up and Down go through the items; Left and Right leave the list.
 * - `data-focus="grid"`: a CSS grid, moved through by its columns.
 * - `data-focus="area"`: anything else; the nearest item on the next line is chosen.
 * - `data-focus-default`: where a group is entered, whatever was in focus there before.
 * - `data-focus-edge`: the arrows do not leave this element by themselves.
 * - `data-focus-scope`: a window over the page. The last one has the remote to itself.
 */
export type Direction = 'up' | 'down' | 'left' | 'right';
export type GroupKind = 'row' | 'list' | 'grid' | 'area';

const GROUP = '[data-focus]';
const FOCUSABLE =
  'button:not(:disabled), a[href], input:not(:disabled), textarea:not(:disabled), [tabindex="0"]';

export const isVertical = (direction: Direction) => direction === 'up' || direction === 'down';
export const isForward = (direction: Direction) => direction === 'down' || direction === 'right';

export const isGroup = (element: Element) => element.matches(GROUP);
export const kindOf = (element: Element) =>
  (element.getAttribute('data-focus') as GroupKind | null) ?? 'area';

export function isFocusable(element: Element | null | undefined): element is HTMLElement {
  return (
    element instanceof HTMLElement &&
    element.isConnected &&
    element.matches(FOCUSABLE) &&
    element.getClientRects().length > 0 &&
    !element.closest('[inert]') &&
    getComputedStyle(element).visibility !== 'hidden'
  );
}

export const closestFocusable = (element: Element | null) =>
  element?.closest<HTMLElement>(FOCUSABLE) ?? null;

/** The group around an element, not the element itself. */
export function groupAround(element: Element, scope: Element): HTMLElement {
  const group = element.parentElement?.closest<HTMLElement>(`${GROUP},[data-focus-scope]`);
  return group && scope.contains(group) ? group : (scope as HTMLElement);
}

/** The items and the inner groups that belong to a group directly, in the order of the page. */
export function entriesOf(container: Element): HTMLElement[] {
  const entries: HTMLElement[] = [];
  const collect = (parent: Element) => {
    for (const child of Array.from(parent.children)) {
      if (child.matches(`${GROUP},${FOCUSABLE}`)) entries.push(child as HTMLElement);
      else collect(child);
    }
  };
  collect(container);
  return entries;
}

/** The first item in a group that can take the focus. */
export function firstIn(container: Element): HTMLElement | undefined {
  for (const entry of entriesOf(container)) {
    const found = isGroup(entry) ? firstIn(entry) : isFocusable(entry) ? entry : undefined;
    if (found) return found;
  }
  return undefined;
}

/** Takes the focus: an item itself, or a group with something in it that can. */
export const canEnter = (entry: HTMLElement) =>
  isGroup(entry) ? firstIn(entry) !== undefined : isFocusable(entry);

/** Which entry of a group holds an element. */
export function entryWith(container: Element, element: Element): HTMLElement | undefined {
  return entriesOf(container).find((entry) => entry.contains(element));
}
