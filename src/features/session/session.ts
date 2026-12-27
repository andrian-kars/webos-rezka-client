import { api } from '../../api/client';
import { savedMirror } from '../../api/serviceStore';
import type { Status } from '../../api/types';
import { beginRequest, currentRequest, type ScreenRequest, useScreen } from '../../app/request';
import {
  currentRoute,
  forgetSnapshots,
  loadRoute,
  resetHistory,
  routeHistory,
  type Screen,
  setRoute,
} from '../../app/router';
import { HOME, PROFILE } from '../../app/routes';
import { focusFirst } from '../../focus';
import { t } from '../../i18n/i18n';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { takeLastPlayed } from '../player/lastPlayed';
import { endPlayer, resumeLastPlayed } from '../player/session';
import {
  cancelProgressRetry,
  dropProgressQueue,
  openProgressQueue,
  progressSettled,
  unsentPositions,
} from '../progress/progress';
import { accountVersion, forgetAccountData, mirrorOptions, useSession } from './sessionStore';

const ACCOUNT_FRESH_MS = 10 * 60 * 1000;
const { getState: session, setState: setSession } = useSession;

/** What was playing when the TV closed the app. */
let lastPlayed = takeLastPlayed();
let statusAt = 0;
let recoveringVersion = -1;

const focusBootScreen = () => {
  focusFirst(document.querySelector('.boot-screen') ?? undefined);
};

/** The site no longer knows the session, so the app asks once who is signed in now. */
async function recoverAccount(owner: number) {
  const { status, isChangingAccount } = session();
  if (owner !== accountVersion() || isChangingAccount || !status?.account) return;
  if (recoveringVersion === owner) return;
  recoveringVersion = owner;
  const isCurrent = () => owner === accountVersion() && !session().isChangingAccount;
  try {
    const value = await api.call('status', {});
    if (isCurrent()) await applyStatus(value);
  } catch (error) {
    const known = session().status;
    if (owner !== accountVersion() || !known) return;
    setSession({ connectionError: errorText(error) });
    const capabilities = { progress: false, watched: false, episodeSync: false };
    await applyStatus({ ...known, account: null, capabilities });
    focusBootScreen();
  } finally {
    if (recoveringVersion === owner) recoveringVersion = -1;
  }
}

/** Another account or mirror: nothing on the screen or in memory may stay from the one before. */
async function changeAccount(value: Status) {
  const { status, accountVersion: version } = session();
  setSession({ isChangingAccount: true, accountVersion: version + 1 });
  beginRequest();
  cancelProgressRetry();
  endPlayer();
  const route = currentRoute();
  const isSameMirror = status?.mirror === value.mirror;
  const origin =
    isSameMirror && route.name === 'profile'
      ? [...routeHistory()].reverse().find(({ name }) => name !== 'profile' && name !== 'bookmarks')
      : undefined;
  resetHistory(origin ? [origin] : []);
  forgetSnapshots();
  useScreen.setState({ isLoading: false, error: '' });
  forgetAccountData(value.mirror);
  if (route.name !== 'profile' && route.name !== 'settings') setRoute(HOME);
  // The player's last position is on its way in the old account's queue.
  await afterRender();
  await progressSettled();
  if (!value.account) dropProgressQueue();
}

export async function applyStatus(value: Status) {
  const { status } = session();
  const isChanged = status?.account?.id !== value.account?.id || status?.mirror !== value.mirror;
  const isOpened = status?.signInRequired && !value.signInRequired;
  if (isChanged) await changeAccount(value);
  statusAt = Date.now();
  setSession({ status: value, mirror: value.mirror });
  const owner = accountVersion();
  // Not awaited by a failed save: changing the account waits for that save to end.
  api.onAuthRequired = () => void recoverAccount(owner);
  openProgressQueue();
  setSession({ isChangingAccount: false });
  if (value.signInRequired) setRoute(PROFILE);
  else if (isOpened && currentRoute().name === 'profile') setRoute(HOME);

  const last = lastPlayed;
  lastPlayed = undefined;
  const account = value.account?.id ?? '';
  if (last && !value.signInRequired && last.mirror === value.mirror && last.account === account) {
    await resumeLastPlayed(last);
  } else await loadRoute();
}

/** Connects to the site, by another mirror if one is given. */
export async function initialize(newMirror = '') {
  setSession({ isInitializing: true, connectionError: '', accountError: '' });
  try {
    await progressSettled();
    const value = newMirror
      ? await api.call('configure', { mirror: newMirror })
      : await api.call('status', {});
    setSession({ isInitializing: false });
    await applyStatus(value);
  } catch (error) {
    const mirror = newMirror || savedMirror() || session().mirror || mirrorOptions()[0].value;
    setSession({ connectionError: errorText(error), mirror });
  } finally {
    setSession({ isInitializing: false });
    await afterRender();
    if (session().connectionError) focusBootScreen();
  }
}

export async function login(username: string, password: string) {
  if (!username.trim() || !password || session().isSigningIn) return;
  setSession({ isSigningIn: true, accountError: '' });
  cancelProgressRetry();
  try {
    await progressSettled();
    const result = await api.call('login', { username: username.trim(), password });
    if (!result.account) {
      throw new Error(t('The server did not confirm the sign-in. Check your account details.'));
    }
    await applyStatus(result);
  } catch (error) {
    setSession({ accountError: errorText(error) });
  } finally {
    setSession({ isSigningIn: false });
  }
}

/** Throws when the site did not sign out. `onSignedOut` runs before the app shows a guest's screens. */
export async function logout(onSignedOut: () => void) {
  await progressSettled();
  if (unsentPositions().length) {
    throw new Error(
      t(
        'There is unsaved progress. Save it again or delete the queue in the notification before signing out.',
      ),
    );
  }
  cancelProgressRetry();
  const result = await api.call('logout', {});
  onSignedOut();
  // Without a connection there is no Home to go to, so it connects again, now as a guest.
  if (session().connectionError) {
    await initialize();
    return;
  }
  await applyStatus(result);
  await afterRender();
  focusFirst(document.querySelector('.login-form') ?? undefined);
}

export async function changeMirror(value: string) {
  const { mirror, connectionError } = session();
  if (value === mirror && !connectionError) return;
  await progressSettled();
  if (unsentPositions().length) {
    const accountError = t(
      'First save or delete the progress queue in the notification. Then you can change the mirror.',
    );
    setSession({ accountError });
    return;
  }
  await initialize(value);
}

async function refreshAccount(request: ScreenRequest) {
  const owner = accountVersion();
  const isCurrent = () => owner === accountVersion() && request.isCurrent();
  setSession({ isAccountLoading: true, accountError: '' });
  try {
    const result = await api.call('status', {}, { signal: request.signal });
    if (!isCurrent()) return;
    const { status } = session();
    if (result.account?.id !== status?.account?.id || result.mirror !== status?.mirror) {
      await applyStatus(result);
    } else {
      statusAt = Date.now();
      setSession({ status: result });
    }
  } catch (error) {
    if (isCurrent()) setSession({ accountError: errorText(error) });
  } finally {
    if (currentRequest().signal === request.signal) setSession({ isAccountLoading: false });
  }
}

export const profileScreen: Screen = {
  async load(request) {
    if (Date.now() - statusAt < ACCOUNT_FRESH_MS) setSession({ isAccountLoading: false });
    else await refreshAccount(request);
  },
};
