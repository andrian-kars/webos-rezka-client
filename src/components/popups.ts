/**
 * The lists and panels that open over everything else. Back closes the last one, wherever the
 * focus is.
 */
const popups: (() => void)[] = [];

/** Returns a function that takes it off again. */
export function registerPopup(close: () => void) {
  popups.push(close);
  return () => {
    popups.splice(popups.indexOf(close), 1);
  };
}

export const isPopupOpen = () => popups.length > 0;

/** False when there was none. */
export function closeTopPopup(): boolean {
  const close = popups.at(-1);
  close?.();
  return close !== undefined;
}
