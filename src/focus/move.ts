import {
  canEnter,
  type Direction,
  entriesOf,
  entryWith,
  groupAround,
  isFocusable,
  isForward,
  isGroup,
  isVertical,
  kindOf,
} from './groups';

/** The item each row and grid had in focus last, to come back to. */
const lastFocused = new WeakMap<Element, HTMLElement>();

export function rememberFocus(target: HTMLElement) {
  const group = target.closest('[data-focus="row"],[data-focus="grid"]');
  if (group) lastFocused.set(group, target);
}

type Span = { start: number; end: number };
type Place = { entry: HTMLElement; main: Span; cross: Span };

const spanGap = (a: Span, b: Span) => Math.max(0, a.start - b.end, b.start - a.end);
const middle = (span: Span) => (span.start + span.end) / 2;

/** `main` runs in the direction of the move, so that ahead always means a larger number. */
function place(entry: HTMLElement, direction: Direction): Place {
  const box = entry.getBoundingClientRect();
  const vertical: Span = { start: box.top, end: box.bottom };
  const horizontal: Span = { start: box.left, end: box.right };
  const main = isVertical(direction) ? vertical : horizontal;
  return {
    entry,
    main: isForward(direction) ? main : { start: -main.end, end: -main.start },
    cross: isVertical(direction) ? horizontal : vertical,
  };
}

/** Of the items side by side, the one that lies closest to where the focus comes from. */
function closestAcross(places: Place[], from: Span): Place | undefined {
  let best: Place | undefined;
  for (const candidate of places) {
    if (!best) {
      best = candidate;
      continue;
    }
    const gap = spanGap(candidate.cross, from) - spanGap(best.cross, from);
    const offset =
      Math.abs(middle(candidate.cross) - middle(from)) -
      Math.abs(middle(best.cross) - middle(from));
    if (gap < -1 || (Math.abs(gap) <= 1 && offset < -1)) best = candidate;
  }
  return best;
}

/** The entries on the first line of a list of places: those that start before its first one is half over. */
function firstLine(places: Place[]): Place[] {
  if (!places.length) return [];
  const first = places.reduce((a, b) => (b.main.start < a.main.start ? b : a));
  return places.filter((item) => item.main.start < middle(first.main));
}

function nearest(
  container: Element,
  current: HTMLElement,
  active: HTMLElement,
  direction: Direction,
): HTMLElement | undefined {
  const from = place(current, direction);
  const origin = place(active, direction).cross;
  const ahead = entriesOf(container)
    .filter((entry) => entry !== current && canEnter(entry))
    .map((entry) => place(entry, direction))
    .filter((item) => {
      const overlap = from.main.end - item.main.start;
      const size = Math.min(from.main.end - from.main.start, item.main.end - item.main.start);
      return overlap <= size / 2 && item.main.end > from.main.end;
    });
  if (isVertical(direction)) return closestAcross(firstLine(ahead), origin)?.entry;
  // Sideways only to what lies beside it: a jump to another line is never what an arrow means.
  return firstLine(ahead.filter((item) => spanGap(item.cross, origin) === 0))[0]?.entry;
}

function sibling(container: Element, current: HTMLElement, forward: boolean) {
  const entries = entriesOf(container);
  const by = forward ? 1 : -1;
  for (let index = entries.indexOf(current) + by; entries[index]; index += by) {
    if (canEnter(entries[index])) return entries[index];
  }
  return undefined;
}

const columnsOf = (grid: Element) =>
  Math.max(
    1,
    getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/).filter(Boolean).length,
  );

function inGrid(grid: Element, current: HTMLElement, direction: Direction) {
  const entries = entriesOf(grid);
  const index = entries.indexOf(current);
  const columns = columnsOf(grid);
  const row = Math.floor(index / columns);
  if (!isVertical(direction)) {
    const next = index + (isForward(direction) ? 1 : -1);
    return Math.floor(next / columns) === row ? entries[next] : undefined;
  }
  if (direction === 'up') return entries[index - columns];
  // A last line that is too short to reach this column is still the next line.
  const isLastRow = row === Math.floor((entries.length - 1) / columns);
  return isLastRow ? undefined : entries[Math.min(index + columns, entries.length - 1)];
}

/** Which item of a group takes the focus that comes into it. */
function enter(
  entry: HTMLElement,
  active: HTMLElement,
  direction: Direction,
): HTMLElement | undefined {
  if (!isGroup(entry)) return entry;
  const preferred = entry.querySelector('[data-focus-default]');
  // From below, a long grid is entered by its last line and not by a default far above it.
  if (isFocusable(preferred) && !(kindOf(entry) === 'grid' && direction === 'up')) return preferred;
  const remembered = lastFocused.get(entry);
  if (remembered && entry.contains(remembered) && isFocusable(remembered)) return remembered;

  const kind = kindOf(entry);
  let entries = entriesOf(entry);
  if (kind === 'grid' && isVertical(direction)) {
    const columns = columnsOf(entry);
    const lastRow = Math.floor((entries.length - 1) / columns) * columns;
    entries = direction === 'down' ? entries.slice(0, columns) : entries.slice(lastRow);
  }
  entries = entries.filter(canEnter);
  if (!entries.length) return undefined;
  // A list has an order of its own. Where its items stand can still change, as when the menu slides open.
  if (kind === 'list' && isVertical(direction)) {
    return enter(entries[direction === 'down' ? 0 : entries.length - 1], active, direction);
  }
  const origin = place(active, direction).cross;
  const places = entries.map((item) => place(item, direction));
  const line = kind === 'row' && isVertical(direction) ? places : firstLine(places);
  const found = closestAcross(line, origin)?.entry;
  return found && enter(found, active, direction);
}

/**
 * Where an arrow leads from the item in focus: first within its group, then within the group
 * around that, and so on. Undefined at the edge of the screen's part that holds the focus.
 */
export function findTarget(
  active: HTMLElement,
  direction: Direction,
  scope: Element,
): HTMLElement | undefined {
  let container = groupAround(active, scope);
  for (;;) {
    const current = entryWith(container, active);
    if (current) {
      const kind = kindOf(container);
      let next: HTMLElement | undefined;
      if (kind === 'grid') next = inGrid(container, current, direction);
      else if (kind === 'area') next = nearest(container, current, active, direction);
      else if ((kind === 'list') === isVertical(direction)) {
        next = sibling(container, current, isForward(direction));
      }
      const target = next && enter(next, active, direction);
      if (target) return target;
    }
    if (container === scope || container.hasAttribute('data-focus-edge')) return undefined;
    container = groupAround(container, scope);
  }
}
