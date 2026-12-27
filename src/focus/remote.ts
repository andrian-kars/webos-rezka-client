import { closestFocusable, type Direction, firstIn, isFocusable } from './groups';
import { createKeyRepeat } from './keyRepeat';
import { findTarget, rememberFocus } from './move';
import { planReveal, reveal } from './reveal';
import { stopScroll } from './scroller';

const KEYS: Record<string, Direction | undefined> = {
  ArrowLeft: 'left',
  ArrowUp: 'up',
  ArrowRight: 'right',
  ArrowDown: 'down',
};
/** Older webOS browsers give only the number. */
const KEY_CODES: Record<number, Direction | undefined> = {
  37: 'left',
  38: 'up',
  39: 'right',
  40: 'down',
};
const WEBOS_BACK = 461;

export const directionOf = (event: KeyboardEvent) => KEYS[event.key] ?? KEY_CODES[event.keyCode];

/** Backspace is Back too, except where it deletes a letter. */
export const isBackKey = (event: { key: string; keyCode: number }) =>
  event.key === 'Escape' || event.key === 'Backspace' || event.keyCode === WEBOS_BACK;

export const isTextField = (element: Element | null): element is HTMLInputElement =>
  element instanceof HTMLTextAreaElement ||
  (element instanceof HTMLInputElement &&
    !['range', 'checkbox', 'radio', 'button', 'submit'].includes(element.type));

/** Gives an item the focus and brings it into view. */
export function focusItem(target: HTMLElement) {
  // Measured before the focus changes the styles, so the TV lays the page out once and not twice.
  const scroll = planReveal(target, document.activeElement);
  target.focus({ preventScroll: true });
  scroll();
}

/** The focus goes to the item marked for it, or else to the first one. */
export function focusFirst(container: Element = document.body) {
  const marked = container.querySelector('[data-autofocus]');
  const target = isFocusable(marked) ? marked : firstIn(container);
  target?.focus({ preventScroll: true });
}

export const activeElement = () =>
  document.activeElement instanceof HTMLElement ? document.activeElement : null;

/** The window on top, which has the remote to itself, or the whole page. */
function currentScope(): HTMLElement {
  const scopes = document.querySelectorAll<HTMLElement>('[data-focus-scope]');
  return scopes[scopes.length - 1] ?? document.body;
}

export type RemoteOptions = {
  onBack: () => void;
  /** Where an arrow leads when there is nothing further that way. A held one stops there. */
  onEdge: (active: HTMLElement, direction: Direction) => HTMLElement | undefined;
  /** Puts the focus back into the page after what had it is gone. */
  onLost: () => void;
};

/** Listens to the remote for the whole app. Returns a function that stops it. */
export function installRemote({ onBack, onEdge, onLost }: RemoteOptions) {
  const repeat = createKeyRepeat();
  let isBackHeld = false;
  let pointer = { x: NaN, y: NaN };

  const reset = () => {
    isBackHeld = false;
    repeat.release();
  };

  const move = (direction: Direction, isHeld: boolean) => {
    const scope = currentScope();
    const active = activeElement();
    if (!active || !scope.contains(active) || !isFocusable(active)) {
      if (scope === document.body) onLost();
      else focusFirst(scope);
      return;
    }
    const target =
      findTarget(active, direction, scope) ??
      (scope === document.body && !isHeld ? onEdge(active, direction) : undefined);
    if (target) focusItem(target);
    // Long texts have nothing to focus, so the arrows scroll to them.
    else if (direction === 'up' || direction === 'down') reveal(active);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const active = activeElement();
    const isEditing = isTextField(active);
    if (isBackKey(event) && !(event.key === 'Backspace' && isEditing)) {
      event.preventDefault();
      if (isBackHeld) return;
      isBackHeld = true;
      onBack();
      return;
    }
    // A held OK would open a title and then press the button that appears under it.
    if (event.key === 'Enter' && event.repeat) {
      event.preventDefault();
      return;
    }
    const direction = directionOf(event);
    if (!direction) return;
    const isSideways = direction === 'left' || direction === 'right';
    if (isEditing && isSideways) {
      const end = active.value.length;
      const isAtEnd = active.selectionStart === end && active.selectionEnd === end;
      // From an empty field both ways lead out, as there is nothing in it to move through.
      if (end > 0 && (direction === 'left' || !isAtEnd)) return;
    }
    event.preventDefault();
    const step = repeat.admit(direction);
    if (step) move(direction, step === 'held');
  };

  const onKeyUp = (event: KeyboardEvent) => {
    if (isBackKey(event)) isBackHeld = false;
    const direction = directionOf(event);
    if (direction) repeat.release(direction);
  };

  const onPointerDown = (event: PointerEvent) => {
    repeat.release();
    const target = closestFocusable(event.target as Element);
    if (!isFocusable(target)) return;
    target.focus({ preventScroll: true });
  };

  /**
   * The pointer of the Magic Remote takes the focus along, so that only one thing on the screen is
   * ever highlighted. Not into a text field, where the focus opens the TV's keyboard.
   */
  const onPointerMove = (event: PointerEvent) => {
    // The browser also reports a move when the page scrolls under a pointer that rests.
    const isResting = event.clientX === pointer.x && event.clientY === pointer.y;
    pointer = { x: event.clientX, y: event.clientY };
    if (isResting) return;
    const target = closestFocusable(event.target as Element);
    if (!target || target === document.activeElement || target.closest('.player')) return;
    if (isTextField(target) || isTextField(activeElement()) || !isFocusable(target)) return;
    target.focus({ preventScroll: true });
  };

  const onFocusIn = (event: FocusEvent) => {
    rememberFocus(event.target as HTMLElement);
  };

  const onWheel = (event: WheelEvent) => {
    for (let item = event.target as Element | null; item; item = item.parentElement)
      stopScroll(item);
  };

  const onVisibility = () => {
    if (document.hidden) reset();
  };

  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('wheel', onWheel, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', reset);
  window.addEventListener('pagehide', reset);

  return () => {
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    document.removeEventListener('pointerdown', onPointerDown);
    document.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('wheel', onWheel);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', reset);
    window.removeEventListener('pagehide', reset);
  };
}
