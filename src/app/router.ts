import { create } from 'zustand';
import { useSession } from '../features/session/sessionStore';
import { activeElement, focusFirst, scrollTarget, scrollTo, stopScroll } from '../focus';
import { afterRender } from '../lib/afterRender';
import { beginRequest, type ScreenRequest, useScreen } from './request';
import { HOME, PROFILE, type Route, routeKey, type RouteName } from './routes';

/** What a screen does when it is opened, returned to and left. */
export type Screen = {
  /** Puts in place what is already known. `saved` is what `capture` returned when it was left. */
  prepare?: (saved?: unknown) => void;
  load?: (request: ScreenRequest) => Promise<void>;
  /** Runs once everything is on the screen. */
  settled?: () => void;
  capture?: () => unknown;
  /** Where the focus goes first, if not to the first item. */
  opensAt?: string;
  /** The focus does not wait for the data. */
  focusesFirst?: boolean;
};

type Snapshot = { focus: string; scroll: number; rows: number[]; screen?: unknown };

export const useRouter = create<{ route: Route }>(() => ({ route: HOME }));
export const currentRoute = () => useRouter.getState().route;

let screens: Partial<Record<RouteName, Screen>> = {};
export function registerScreens(all: Record<RouteName, Screen>) {
  screens = all;
}

let scroller: HTMLElement | null = null;
export function setScroller(element: HTMLElement | null) {
  scroller = element;
}
export const getScroller = () => scroller;

let history: Route[] = [];
export const routeHistory = () => history;
export function resetHistory(routes: Route[] = []) {
  history = routes;
}

const snapshots = new Map<string, Snapshot>();
export function forgetSnapshots(prefix = '') {
  for (const key of snapshots.keys()) if (key.startsWith(prefix)) snapshots.delete(key);
}

/** Counts what the viewer does, so that a screen that loads slowly does not take the focus back. */
let inputs = 0;
export function countInput() {
  inputs++;
}

const rowsOf = (element: Element | null) =>
  Array.from(element?.querySelectorAll<HTMLElement>('.poster-row') ?? []);
const isWindowOpen = () => document.querySelector('[data-focus-scope]') !== null;

/** Remembers the focus and the scroll positions, to come back to them. */
export function capture() {
  const route = currentRoute();
  snapshots.set(routeKey(route), {
    focus: activeElement()?.dataset.navId ?? '',
    // Where a scroll that still runs will end, not where it is now.
    scroll: scroller ? scrollTarget(scroller, 'scrollTop') : 0,
    rows: rowsOf(scroller).map((row) => scrollTarget(row, 'scrollLeft')),
    screen: screens[route.name]?.capture?.(),
  });
}

export function focusContent() {
  const { opensAt } = screens[currentRoute().name] ?? {};
  const first = opensAt ? scroller?.querySelector<HTMLElement>(opensAt) : null;
  if (first) first.focus({ preventScroll: true });
  else focusFirst(scroller ?? undefined);
}

/** True when the item that had the focus is there again. */
export async function restoreFocus(): Promise<boolean> {
  await afterRender();
  const snapshot = snapshots.get(routeKey(currentRoute()));
  if (scroller) {
    stopScroll(scroller);
    scroller.scrollTop = snapshot?.scroll ?? 0;
    rowsOf(scroller).forEach((row, index) => {
      stopScroll(row);
      row.scrollLeft = snapshot?.rows[index] ?? 0;
    });
  }
  if (isWindowOpen()) return false;
  const target = snapshot?.focus
    ? Array.from(document.querySelectorAll<HTMLElement>('[data-nav-id]')).find(
        (item) => item.dataset.navId === snapshot.focus,
      )
    : undefined;
  if (target) target.focus({ preventScroll: true });
  else focusContent();
  return target !== undefined;
}

const isBlocked = () => {
  const { isInitializing, connectionError } = useSession.getState();
  return isInitializing || connectionError !== '';
};

/** Loads what the open screen shows. */
export async function loadRoute(isBack = false) {
  if (isBlocked()) return;
  const inputsBefore = inputs;
  const route = currentRoute();
  const screen = screens[route.name] ?? {};
  const request = beginRequest();
  useScreen.setState({ isLoading: false, error: '' });
  screen.prepare?.(isBack ? snapshots.get(routeKey(route))?.screen : undefined);
  const isRestored = isBack || screen.focusesFirst ? await restoreFocus() : false;
  await screen.load?.(request);
  if (!request.isCurrent() || inputs !== inputsBefore) return;
  if (!isRestored || !scroller?.contains(document.activeElement)) await restoreFocus();
  screen.settled?.();
}

export function setRoute(route: Route) {
  useRouter.setState({ route });
}

/** Changes the open screen itself, so that Back leaves it instead of undoing each choice. */
export function replaceRoute(route: Route) {
  forgetSnapshots(routeKey(route));
  setRoute(route);
  if (!scroller) return;
  stopScroll(scroller);
  scroller.scrollTop = 0;
}

/** Opens a screen. `prepare` runs between leaving the old one and showing the new one. */
export async function navigate(wanted: Route, prepare?: () => void) {
  if (isBlocked()) return;
  const mustSignIn = useSession.getState().status?.signInRequired && wanted.name !== 'settings';
  const target = mustSignIn ? PROFILE : wanted;
  const route = currentRoute();
  if (routeKey(route) === routeKey(target) && target.name !== 'details') {
    snapshots.delete(routeKey(target));
    if (scroller) scrollTo(scroller, 'scrollTop', 0);
    await afterRender();
    focusContent();
    return;
  }
  capture();
  history.push(route);
  snapshots.delete(routeKey(target));
  prepare?.();
  setRoute(target);
  await afterRender();
  if (scroller) {
    stopScroll(scroller);
    scroller.scrollTop = 0;
  }
  await loadRoute();
}

/** Goes to the screen before this one. False when there is none. */
export function goBack(): boolean {
  const route = currentRoute();
  const isSignInOnly = useSession.getState().status?.signInRequired;
  const previous = history.pop() ?? (route.name !== 'home' && !isSignInOnly ? HOME : undefined);
  if (!previous) return false;
  capture();
  setRoute(isSignInOnly && previous.name !== 'settings' ? PROFILE : previous);
  void loadRoute(true);
  return true;
}
