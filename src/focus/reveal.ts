import { scrollTarget, scrollTo } from './scroller';

/** Where the title of the row in focus rests on Home, so the eye does not have to look for it. */
const SHELF_TOP = 32;
/** Part of the screen's height that stays free above and below the item in focus. */
const MARGIN = 0.16;

const scrolls = (element: Element) =>
  element.scrollHeight > element.clientHeight &&
  /auto|scroll/.test(getComputedStyle(element).overflowY);

/** The nearest scroll position that shows a span with some space around it. */
function within(start: number, end: number, view: number, size: number, margin: number) {
  const space = Math.max(0, Math.min(margin, (size - (end - start)) / 2));
  if (start - space < view) return start - space;
  if (end + space > view + size) return Math.min(start - space, end + space - size);
  return view;
}

type Scroll = () => void;

function planAcross(target: HTMLElement): Scroll | undefined {
  const row = target.closest<HTMLElement>('[data-focus="row"]');
  if (!row || row.scrollWidth <= row.clientWidth) return undefined;
  const box = target.getBoundingClientRect();
  const start = box.left - row.getBoundingClientRect().left + row.scrollLeft;
  // A part of the next poster stays in sight, so it is clear that the row goes on.
  const next = within(
    start,
    start + box.width,
    scrollTarget(row, 'scrollLeft'),
    row.clientWidth,
    box.width * 0.4,
  );
  return () => {
    scrollTo(row, 'scrollLeft', next);
  };
}

function planDown(target: HTMLElement, from: Element | null): Scroll | undefined {
  let view: HTMLElement | null = target.parentElement;
  while (view && !scrolls(view)) view = view.parentElement;
  if (!view) return undefined;
  const root = view;
  const top = view.getBoundingClientRect().top - view.scrollTop;
  const shelf = target.closest<HTMLElement>('[data-focus-lock]');
  if (shelf && !shelf.contains(from)) {
    const isFirst = view.querySelector('[data-focus-lock]') === shelf;
    const next = isFirst ? 0 : shelf.getBoundingClientRect().top - top - SHELF_TOP;
    return () => {
      scrollTo(root, 'scrollTop', next);
    };
  }
  const box = target.getBoundingClientRect();
  const start = box.top - top;
  const margin = view.clientHeight * MARGIN;
  if (shelf) {
    const next = within(
      start,
      start + box.height,
      scrollTarget(root, 'scrollTop'),
      root.clientHeight,
      0,
    );
    return () => {
      scrollTo(root, 'scrollTop', next);
    };
  }
  // What can be seen from the top of the page is shown from there, with the heading above it.
  const next =
    start + box.height + margin <= view.clientHeight
      ? 0
      : within(
          start,
          start + box.height,
          scrollTarget(view, 'scrollTop'),
          view.clientHeight,
          margin,
        );
  return () => {
    scrollTo(root, 'scrollTop', next);
  };
}

/**
 * Measures what it takes to bring an item into view, and returns the function that does it.
 * `from` is what had the focus before: a move within a row leaves the page where it is.
 */
export function planReveal(target: HTMLElement, from: Element | null = null): Scroll {
  const across = planAcross(target);
  const down = planDown(target, from);
  return () => {
    across?.();
    down?.();
  };
}

/** Brings an item into view, in its row and on its page. */
export function reveal(target: HTMLElement) {
  planReveal(target)();
}
