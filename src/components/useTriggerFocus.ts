import { type RefObject, useLayoutEffect, useRef } from 'react';
import { isFocusable } from '../focus';

/**
 * Gives the focus back to the button that opened a popup. The button may be disabled for a while,
 * as when a choice makes the page load, and then gets the focus once it works again, unless the
 * viewer moved on.
 */
export function useTriggerFocus(
  trigger: RefObject<HTMLElement | null>,
  isOpen: boolean,
  isDisabled = false,
) {
  const isPending = useRef(false);
  useLayoutEffect(() => {
    if (isOpen) {
      isPending.current = true;
      return;
    }
    const target = trigger.current;
    if (!isPending.current || isDisabled || !target) return;
    isPending.current = false;
    const active = document.activeElement;
    if ((active === document.body || active === target) && isFocusable(target)) {
      target.focus({ preventScroll: true });
    }
  }, [trigger, isOpen, isDisabled]);
}
