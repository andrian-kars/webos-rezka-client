import { create } from 'zustand';
import { api, ApiError } from '../../api/client';
import type { SaveProgress } from '../../api/types';
import { serviceText, t } from '../../i18n/i18n';
import { readStored, removeStored, store } from '../../lib/storage';
import { errorText } from '../../lib/text';
import { noteWatchedPosition } from '../home/shelves';
import { createProgressQueue, type ProgressQueue, type SaveState } from '../player/playback';
import {
  accountVersion,
  currentStatus,
  onAccountChange,
  useSession,
} from '../session/sessionStore';

type SyncState = {
  status: SaveState['status'];
  count: number;
  error: string;
  /** HDRezka did not take the current episode, though the position is safe on the TV. */
  episodeError: string;
  pending: SaveProgress[];
};
const settled: SyncState = { status: 'idle', count: 0, error: '', episodeError: '', pending: [] };

/** The watch positions on their way to the service. */
export const useProgressSync = create<SyncState>(() => settled);

let queue: ProgressQueue | undefined;
let storageKey = '';
let episodeToRetry: SaveProgress | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let isRetryUsed = false;

onAccountChange(() => {
  episodeToRetry = undefined;
  useProgressSync.setState({ episodeError: '' });
});

export const unsentPositions = () => queue?.pending() ?? [];
export const progressSettled = async () => queue?.idle();
export function dropProgressQueue() {
  queue?.clear();
}
export function cancelProgressRetry() {
  clearTimeout(retryTimer);
}

/** Keeps the queue on the TV, in case the app is closed before it is empty. */
const keep = (pending: SaveProgress[]) =>
  pending.length ? store(storageKey, pending) : removeStored(storageKey);

async function write(value: SaveProgress) {
  if (useSession.getState().isChangingAccount || !currentStatus()?.account) {
    throw new ApiError(
      'ACCOUNT_CHANGED',
      t("The account changed. The position was kept in the previous account's queue."),
    );
  }
  const version = accountVersion();
  const result = await api.call('saveProgress', value);
  if (version !== accountVersion() || value.localOnly) return;
  // Trouble with the site never holds up the next position, which is saved on the TV.
  episodeToRetry = result.episodeSynced ? undefined : value;
  const problem = result.syncError?.message ?? 'HDRezka did not confirm the current episode.';
  useProgressSync.setState({ episodeError: result.episodeSynced ? '' : serviceText(problem) });
}

function createAccountQueue() {
  const created = createProgressQueue(write, ({ status, count, error }) => {
    useProgressSync.setState({ status, count });
    if (error) useProgressSync.setState({ error: errorText(error) });
    if (status === 'synced' || status === 'idle') useProgressSync.setState({ error: '' });
    queueMicrotask(() => {
      if (queue !== created) return;
      const pending = created.pending();
      useProgressSync.setState({ pending });
      if (!storageKey || keep(pending)) return;
      useProgressSync.setState({
        error: t(
          'Could not save the queue on this device. Keep the app open and try sending again.',
        ),
      });
    });
    const isTemporary = error instanceof ApiError && error.retryable;
    if (status === 'failed' && isTemporary && !isRetryUsed) {
      isRetryUsed = true;
      retryTimer = setTimeout(() => void created.retry(), 5000);
    }
  });
  return created;
}

const isPosition = (item: Partial<SaveProgress> | null): item is SaveProgress =>
  typeof item?.id === 'string' &&
  Number.isFinite(item.position) &&
  typeof item.duration === 'number' &&
  item.duration > 0;

/** Opens the queue of the account that is signed in now, with what it had left. */
export function openProgressQueue() {
  const status = currentStatus();
  const nextKey = status?.account ? `rezka.pending.${status.mirror}.${status.account.id}` : '';
  if (nextKey === storageKey) return;
  cancelProgressRetry();
  if (storageKey) keep(unsentPositions());
  storageKey = '';
  queue?.clear();
  queue = undefined;
  isRetryUsed = false;
  useProgressSync.setState({ pending: [] });
  if (!nextKey) return;

  storageKey = nextKey;
  const created = createAccountQueue();
  queue = created;
  const saved = readStored(nextKey);
  const left = Array.isArray(saved) ? saved.filter(isPosition) : [];
  if (!left.length) return;
  // Only on the TV: an old episode must not replace a newer one on HDRezka.
  created.restore(left.map((value) => ({ ...value, localOnly: true })));
  queueMicrotask(() => {
    if (queue === created && !useSession.getState().isChangingAccount) void created.retry();
  });
}

export function saveProgress(value: SaveProgress) {
  noteWatchedPosition(value);
  const status = currentStatus();
  if (useSession.getState().isChangingAccount || !status?.account) return;
  if (status.capabilities.progress) queue?.enqueue(value);
}

export function retrySaves() {
  isRetryUsed = true;
  void queue?.retry();
}

export function retryEpisodeSync() {
  if (episodeToRetry && !unsentPositions().length) {
    queue?.enqueue({ ...episodeToRetry, retry: true });
  }
}
