import { create } from 'zustand';
import { api } from '../../api/client';
import type { Methods } from '../../api/types';
import { currentRoute } from '../../app/router';
import { t } from '../../i18n/i18n';
import { errorText } from '../../lib/text';
import { expireShelf, loadShelf } from '../home/shelves';
import { accountVersion, currentStatus, onAccountChange } from '../session/sessionStore';
import { useDetails } from './detailsStore';

export type WatchedChange = Methods['setEpisodeWatched']['params'];
type Failure = { change: WatchedChange; error: string };
type WatchedState = {
  pending: string[];
  failures: Record<string, Failure>;
  /** What was done last, to tell the viewer. */
  note: string;
};
const none: WatchedState = { pending: [], failures: {}, note: '' };

/** Watched marks on their way to the account. */
export const useWatched = create<WatchedState>(() => none);
const { getState: state, setState: setWatched } = useWatched;

export const watchedError = ({ failures }: WatchedState) =>
  Object.values(failures)
    .map((item) => item.error)
    .join(' · ');

/** The latest wish for an episode whose mark is still on its way. */
const wanted = new Map<string, WatchedChange>();
onAccountChange(() => {
  wanted.clear();
  setWatched(none);
});

const keyOf = ({ url, season, episode }: WatchedChange) => `${url}:${season}:${episode}`;
const without = (failures: WatchedState['failures'], key: string) =>
  Object.fromEntries(Object.entries(failures).filter(([other]) => other !== key));

/** The site has confirmed the mark, so the page is not loaded once more. */
function showMark({ url, season, episode, watched }: WatchedChange) {
  const { details } = useDetails.getState();
  if (details?.url === url) {
    const episodes = details.episodes.map((item) =>
      item.season === season && item.episode === episode ? { ...item, watched } : item,
    );
    useDetails.setState({ details: { ...details, episodes } });
  }
  expireShelf('continue');
  if (currentRoute().name === 'home') void loadShelf('continue');
}

export async function setEpisodeWatched(change: WatchedChange) {
  const status = currentStatus();
  if (!status?.account || !status.capabilities.watched) return;
  const key = keyOf(change);
  if (state().pending.includes(key)) {
    wanted.set(key, change);
    return;
  }
  const version = accountVersion();
  const place = { season: change.season, episode: change.episode };
  setWatched(({ pending }) => ({ pending: [...pending, key], note: '' }));
  try {
    await api.call('setEpisodeWatched', change);
    if (version !== accountVersion()) return;
    const note = change.watched
      ? t('Season {season}, episode {episode}: marked as watched in your account.', place)
      : t('Season {season}, episode {episode}: watched mark removed in your account.', place);
    setWatched(({ failures }) => ({ failures: without(failures, key), note }));
    showMark(change);
  } catch (failure) {
    if (version !== accountVersion()) return;
    const error = t('The mark was not saved (season {season}, episode {episode}). {error}', {
      ...place,
      error: errorText(failure),
    });
    setWatched(({ failures }) => ({ failures: { ...failures, [key]: { change, error } } }));
  }
  setWatched(({ pending }) => ({ pending: pending.filter((item) => item !== key) }));
  const next = wanted.get(key);
  wanted.delete(key);
  if (next && next.watched !== change.watched) void setEpisodeWatched(next);
}

export function retryWatched() {
  for (const { change } of Object.values(state().failures)) void setEpisodeWatched(change);
}

export function closeWatchedNote() {
  setWatched({ note: '' });
}
