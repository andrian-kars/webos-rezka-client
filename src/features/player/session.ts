import { create } from 'zustand';
import { api } from '../../api/client';
import type { PlaybackSource } from '../../api/types';
import { currentRequest, useScreen } from '../../app/request';
import {
  capture,
  currentRoute,
  loadRoute,
  resetHistory,
  restoreFocus,
  setRoute,
} from '../../app/router';
import { HOME } from '../../app/routes';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { chosenEpisode, noDetails, selectionKey, useDetails } from '../details/detailsStore';
import { expireShelf } from '../home/shelves';
import { updatePreferences } from '../preferences/preferences';
import { currentStatus } from '../session/sessionStore';
import { useTrailer } from '../trailer/trailerStore';
import { forgetLastPlayed, type LastPlayed, saveLastPlayed } from './lastPlayed';
import { createPlayer, type Player } from './player';

/** The open player, if any. */
export const usePlayerSession = create<{ player?: Player }>(() => ({}));
export const openPlayer = () => usePlayerSession.getState().player;
const { getState: page, setState: setPage } = useDetails;

/* The video is asked for by Watch alone: looking at titles and episodes costs no request for it. */

type SourceRequest = { key: string; promise: Promise<PlaybackSource | undefined> };
let sourceController = new AbortController();
let sourceRequest: SourceRequest | undefined;

function cancelSource() {
  sourceController.abort();
  sourceRequest = undefined;
  if (page().sourceError) setPage({ sourceError: '' });
}
useDetails.subscribe((state, before) => {
  if (selectionKey(state) !== selectionKey(before)) cancelSource();
});

async function fetchSource(key: string, signal: AbortSignal) {
  const { details, translatorId } = page();
  if (!details) return undefined;
  const { id, url, favs } = details;
  const { season, episode } = chosenEpisode(page()) ?? {};
  try {
    const params = { id, url, favs, translatorId, season, episode };
    const source = await api.call('streams', params, { signal });
    return signal.aborted || key !== selectionKey(page()) ? undefined : source;
  } catch (error) {
    if (!signal.aborted && key === selectionKey(page())) {
      setPage({ sourceError: errorText(error) });
      sourceRequest = undefined;
    }
    return undefined;
  }
}

function loadSource(key: string) {
  if (sourceRequest?.key === key) return sourceRequest.promise;
  cancelSource();
  sourceController = new AbortController();
  const { signal } = sourceController;
  // Leaving the page cancels it too.
  currentRequest().signal.addEventListener('abort', () => {
    if (sourceController.signal === signal) cancelSource();
  });
  const promise = fetchSource(key, signal);
  sourceRequest = { key, promise };
  return promise;
}

/** Goes up when a window opens or closes, which calls off a video that is still being asked for. */
let interruptions = 0;
export function interruptPlay() {
  interruptions++;
}

export async function play(startAt?: number) {
  const key = selectionKey(page());
  const isTrailerOpen = () => useTrailer.getState().isOpen;
  if (!key || page().isStarting || isTrailerOpen()) return;
  const before = interruptions;
  capture();
  setPage({ isStarting: true });
  try {
    const source = await loadSource(key);
    const isWanted = key === selectionKey(page()) && currentRoute().name === 'details';
    if (!source || !isWanted || before !== interruptions || isTrailerOpen()) return;
    updatePreferences({ translatorId: page().translatorId });
    await startPlayer(source, startAt);
  } finally {
    setPage({ isStarting: false });
    if (page().sourceError) {
      await afterRender();
      document
        .querySelector<HTMLElement>('.detail-source-error button')
        ?.focus({ preventScroll: true });
    }
  }
}

async function startPlayer(source: PlaybackSource, startAt?: number) {
  const { details, translatorId } = page();
  if (!details) return;
  const player = createPlayer({
    details,
    translatorId,
    episode: chosenEpisode(page()),
    preparedSource: source,
    startAt,
    onSelection({ details, translatorId, episode }) {
      setPage({
        details,
        translatorId,
        season: episode?.season ?? 1,
        episode: episode?.episode,
        resumeFrom: undefined,
      });
    },
    onPosition: rememberPosition,
    onClose: () => void closePlayer(),
  });
  // What is watched now belongs into Continue watching.
  expireShelf('continue');
  usePlayerSession.setState({ player });
  await afterRender();
  if (openPlayer() === player) player.start();
}

/** Null after a video that ended: there is no going back to it. */
function rememberPosition(position: number | null) {
  const { details, translatorId } = page();
  const status = currentStatus();
  if (position === null) {
    forgetLastPlayed();
    return;
  }
  if (!details || !status || !openPlayer()) return;
  const { id, url, title, type } = details;
  const { season, episode } = chosenEpisode(page()) ?? {};
  saveLastPlayed({
    mirror: status.mirror,
    account: status.account?.id ?? '',
    content: { id, url, title, type },
    translatorId,
    season,
    episode,
    position,
  });
}

/** Takes the player away, whatever it is doing. */
export function endPlayer() {
  const player = openPlayer();
  if (!player) return;
  player.dispose();
  usePlayerSession.setState({ player: undefined });
  sourceRequest = undefined;
  expireShelf('continue');
  forgetLastPlayed();
}

async function closePlayer() {
  endPlayer();
  await restoreFocus();
}

/** The TV may close the app while another one is open. The next start goes back to the video. */
export async function resumeLastPlayed(last: LastPlayed) {
  const { content, translatorId, season, episode, position } = last;
  const { id, url, title } = content;
  resetHistory([HOME]);
  setPage({
    ...noDetails,
    summary: content,
    resumeFrom: { id, url, translatorId, season, episode, position: null, completed: false },
  });
  setRoute({ name: 'details', title, url });
  await loadRoute();
  const chosen = chosenEpisode(page());
  const isSame =
    currentRoute().url === url &&
    page().details?.url === url &&
    !useScreen.getState().isLoading &&
    page().translatorId === translatorId &&
    chosen?.season === season &&
    chosen?.episode === episode;
  if (isSame) await play(position);
}
