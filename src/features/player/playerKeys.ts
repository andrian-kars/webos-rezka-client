import { isPopupOpen } from '../../components/popups';
import { directionOf, isBackKey } from '../../focus';
import type { Zone } from './player';
import { isNextOffered, type PlayerElements, type PlayerStore } from './playerState';

/** The keys of LG remotes that browsers have no names for. */
const PLAY = 415;
const PAUSE = 19;
const PLAY_PAUSE = 10252;
const REWIND = 412;
const FAST_FORWARD = 417;
/** webOS reports that the pointer appeared or disappeared as keys. Nobody pressed anything. */
const POINTER_KEYS = [1536, 1537];
const MEDIA_KEYS = [PLAY, PAUSE, PLAY_PAUSE, REWIND, FAST_FORWARD];
const SEEK_EVERY_MS = 180;

type Actions = {
  store: PlayerStore;
  elements: PlayerElements;
  toggle: () => void;
  setPlaying: (plays: boolean) => void;
  seek: (direction: number, heldMs: number) => void;
  holdSeek: (isHeld: boolean) => void;
  focusZone: (zone: Zone) => Promise<void>;
  showControls: () => void;
  disarmBack: () => void;
};

/**
 * The remote in the player. The screen has three zones, one above the other: the offer of the next
 * episode, the timeline and the buttons. Left and Right seek, except among the buttons.
 */
export function createPlayerKeys(actions: Actions) {
  const { store, elements, toggle, setPlaying, seek, holdSeek, focusZone, showControls } = actions;
  const { getState: state } = store;
  let held: 'backward' | 'forward' | null = null;
  let heldSince = 0;
  let seekedAt = -Infinity;
  let verticalKey: 'up' | 'down' | null = null;

  function endSeek() {
    held = null;
    seekedAt = -Infinity;
    holdSeek(false);
  }
  function release() {
    verticalKey = null;
    endSeek();
  }

  function pressVertical(direction: 'up' | 'down') {
    if (verticalKey === direction) return;
    verticalKey = direction;
    const isDown = direction === 'down';
    const active = document.activeElement;
    const above: Zone = isNextOffered(state()) ? 'next' : 'hidden';
    if (!state().showControls || active === elements.stage) {
      void focusZone(above === 'next' ? 'next' : isDown ? 'timeline' : 'actions');
    } else if (active === elements.timeline) void focusZone(isDown ? 'actions' : above);
    else if (active && active === elements.next) void focusZone(isDown ? 'timeline' : 'hidden');
    else if (elements.actions?.contains(active)) void focusZone(isDown ? 'hidden' : 'timeline');
    else void focusZone('timeline');
  }

  function moveAmongButtons(isForward: boolean) {
    showControls();
    const buttons = Array.from(
      elements.actions?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons.at(Math.max(0, index + (isForward ? 1 : -1)))?.focus({ preventScroll: true });
  }

  function pressSeek(isForward: boolean) {
    const now = performance.now();
    const next = isForward ? 'forward' : 'backward';
    if (held !== next) {
      held = next;
      heldSince = now;
      seekedAt = -Infinity;
    }
    if (now - seekedAt < SEEK_EVERY_MS) return;
    seekedAt = now;
    holdSeek(true);
    seek(isForward ? 1 : -1, now - heldSince);
    void focusZone('timeline');
  }

  function pressOk() {
    // In the credits OK first brings up the bar, with the next episode in focus.
    if (!state().showControls && isNextOffered(state())) showControls();
    else toggle();
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key, keyCode } = event;
    if (event.defaultPrevented || state().progressError || POINTER_KEYS.includes(keyCode)) return;
    if (!isBackKey(event)) actions.disarmBack();
    if (isPopupOpen()) {
      if (MEDIA_KEYS.includes(keyCode)) event.preventDefault();
      return;
    }
    const active = document.activeElement;
    const isOnVideo = active === elements.stage || active === elements.timeline;
    if (keyCode === PLAY || keyCode === PAUSE || keyCode === PLAY_PAUSE) {
      event.preventDefault();
      if (event.repeat) return;
      if (keyCode === PLAY_PAUSE) toggle();
      else setPlaying(keyCode === PLAY);
      return;
    }
    if ((key === 'Enter' || key === ' ') && isOnVideo) {
      event.preventDefault();
      if (!event.repeat) pressOk();
      return;
    }
    if (state().error) {
      showControls();
      return;
    }
    const direction = directionOf(event);
    if (direction === 'up' || direction === 'down') {
      event.preventDefault();
      pressVertical(direction);
      return;
    }
    if (direction && elements.actions?.contains(active)) {
      event.preventDefault();
      moveAmongButtons(direction === 'right');
      return;
    }
    const seeks = isOnVideo || !state().showControls || (active && active === elements.next);
    if ((direction && seeks) || keyCode === REWIND || keyCode === FAST_FORWARD) {
      event.preventDefault();
      pressSeek(direction === 'right' || keyCode === FAST_FORWARD);
      return;
    }
    // Any other key keeps the bar up, but only these bring it back.
    if (state().showControls || ['Enter', ' ', 'Tab'].includes(key)) showControls();
  }

  function onKeyUp(event: KeyboardEvent) {
    const direction = directionOf(event);
    if (direction === 'up' || direction === 'down') {
      if (verticalKey === direction) verticalKey = null;
    } else if (direction || event.keyCode === REWIND || event.keyCode === FAST_FORWARD) endSeek();
  }

  return { onKeyDown, onKeyUp, release, isHeld: () => held !== null };
}
