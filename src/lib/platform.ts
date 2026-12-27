type WebOS = { platformBack?: () => void };

/** Leaves the app for the TV's own Home. False when this is not a TV. */
export function platformBack(): boolean {
  const host = window as typeof window & { webOSSystem?: WebOS; PalmSystem?: WebOS };
  const system = host.webOSSystem ?? host.PalmSystem;
  if (typeof system?.platformBack !== 'function') return false;
  system.platformBack();
  return true;
}
