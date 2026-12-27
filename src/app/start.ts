import { api } from '../api/client';
import { checkDaily } from '../features/appUpdate/appUpdate';
import { refreshAccountShelves } from '../features/home/shelves';
import { currentPreferences } from '../features/preferences/preferences';
import { initialize } from '../features/session/session';
import { installRemote } from '../focus';
import { removeStored } from '../lib/storage';
import { back } from './back';
import { onEdge, onLost } from './focusEdges';
import { countInput } from './router';
import './screens';

/**
 * Starts what runs beside the interface. Requests never start from React effects, which may run
 * twice: the site bans whoever asks too much.
 */
export function startApp() {
  for (const event of ['keydown', 'pointerdown', 'wheel']) {
    document.addEventListener(event, countInput, { capture: true, passive: true });
  }
  installRemote({ onBack: back, onEdge, onLost });
  document.addEventListener('visibilitychange', () => {
    const isCovered = document.querySelector('[data-focus-scope]') !== null;
    if (!document.hidden && !isCovered) refreshAccountShelves();
  });
  // Ratings were looked up one title at a time until 0.14.1. Their store is no longer needed.
  removeStored('rezka.ratings');
  void initialize();
  if (api.mode === 'device' && currentPreferences().checkUpdates) void checkDaily();
}
