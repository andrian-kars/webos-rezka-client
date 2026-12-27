import { serviceText, t } from '../i18n/i18n';
import { applyStore, storeRequest, type StoreReply } from './serviceStore';
import type { Methods } from './types';

interface Bridge {
  onservicecallback: (response: string) => void;
  call(uri: string, payload: string): void;
  cancel(): void;
}
declare global {
  interface Window {
    PalmServiceBridge?: new () => Bridge;
  }
}
type Reply = {
  returnValue: boolean;
  result?: unknown;
  errorCode?: string;
  errorText?: string;
  retryable?: boolean;
  store?: StoreReply;
};
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public retryable = false,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const writes = new Set([
  'login',
  'logout',
  'configure',
  'createBookmarkList',
  'renameBookmarkList',
  'deleteBookmarkList',
  'setBookmark',
  'setEpisodeWatched',
  'saveProgress',
]);
const device = location.protocol === 'file:' || !!window.PalmServiceBridge;

export const api = {
  onAuthRequired: undefined as (() => void) | undefined,
  mode: device ? 'device' : import.meta.env.VITE_FIXTURE === '1' ? 'fixture' : 'live',
  async call<K extends keyof Methods>(
    method: K,
    params: Methods[K]['params'],
    options: { signal?: AbortSignal } = {},
  ): Promise<Methods[K]['result']> {
    const authRequired = this.onAuthRequired;
    const signal = writes.has(method) ? undefined : options.signal;
    if (signal?.aborted) throw new ApiError('ABORTED', t('Request cancelled.'));
    let reply: Reply;
    if (device) {
      if (!window.PalmServiceBridge)
        throw new ApiError(
          'SERVICE_UNAVAILABLE',
          t('The webOS network service is unavailable. Reinstall the complete IPK.'),
        );
      const send = (withStore: boolean) =>
        new Promise<Reply>((resolve, reject) => {
          const bridge = new window.PalmServiceBridge!();
          let done = false;
          const finish = (error?: Error, result?: Reply) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            try {
              bridge.cancel();
            } catch {
              /* already completed */
            }
            if (error) reject(error);
            else resolve(result!);
          };
          const abort = () => finish(new ApiError('ABORTED', t('Request cancelled.')));
          const timer = setTimeout(
            () =>
              finish(
                new ApiError('TIMEOUT', t('The network service did not respond in time.'), true),
              ),
            60000,
          );
          signal?.addEventListener('abort', abort, { once: true });
          bridge.onservicecallback = (raw) => {
            try {
              finish(undefined, JSON.parse(raw) as Reply);
            } catch {
              finish(
                new ApiError(
                  'INVALID_RESPONSE',
                  t('The network service sent an invalid response.'),
                ),
              );
            }
          };
          try {
            bridge.call(
              'luna://io.github.andriankars.rezkaclient.service/rpc',
              JSON.stringify({ method, params, store: storeRequest(withStore) }),
            );
          } catch {
            finish(
              new ApiError('SERVICE_UNAVAILABLE', t('Could not start the network service.'), true),
            );
          }
        });
      reply = await send(false);
      // A restarted service first needs the sign-in and positions that the app keeps for it.
      if (reply.errorCode === 'STORE_REQUIRED' && !signal?.aborted) reply = await send(true);
      applyStore(reply.store);
    } else {
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(abort, 60000);
      try {
        const response = await fetch('/api/rpc', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ method, params }),
          signal: controller.signal,
        });
        if (!response.ok)
          throw new ApiError('NETWORK_ERROR', t('The local service is unavailable.'), true);
        reply = (await response.json()) as Reply;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(
          signal?.aborted ? 'ABORTED' : controller.signal.aborted ? 'TIMEOUT' : 'NETWORK_ERROR',
          t(signal?.aborted ? 'Request cancelled.' : 'The network service did not respond.'),
          !signal?.aborted,
        );
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      }
    }
    if (!reply.returnValue) {
      if (reply.errorCode === 'AUTH_REQUIRED' && method !== 'status') authRequired?.();
      throw new ApiError(
        reply.errorCode || 'SERVICE_ERROR',
        serviceText(reply.errorText || 'Network service error.'),
        !!reply.retryable,
      );
    }
    return reply.result as Methods[K]['result'];
  },
};
