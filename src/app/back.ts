import { closeTopPopup } from '../components/popups';
import { closeDialog, useDialog } from '../features/dialogs/dialogs';
import { openPlayer } from '../features/player/session';
import { useSession } from '../features/session/sessionStore';
import { closeTrailer } from '../features/trailer/trailer';
import { useTrailer } from '../features/trailer/trailerStore';
import { focusItem } from '../focus';
import { platformBack } from '../lib/platform';
import { goBack } from './router';

/** The Back key: closes what is on top, then goes a screen back, then leaves the app. */
export function back() {
  if (closeTopPopup()) return;
  if (useDialog.getState().kind) {
    void closeDialog();
    return;
  }
  const { isInitializing, connectionError } = useSession.getState();
  if (isInitializing || connectionError) {
    platformBack();
    return;
  }
  if (useTrailer.getState().isOpen) {
    void closeTrailer();
    return;
  }
  const player = openPlayer();
  if (player) {
    player.requestBack();
    return;
  }
  if (goBack() || platformBack()) return;
  const home = document.querySelector<HTMLElement>('[data-nav-id="nav-home"]');
  if (home) focusItem(home);
}
