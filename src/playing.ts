import type { Content } from './types';

// What the player shows right now, kept because the TV may close the app while another one is open.
const storageKey = 'rezka.playing';
const maxAge = 12 * 60 * 60 * 1000;
export interface Playing { mirror: string; account: string; content: Content; translatorId: string; season?: number; episode?: number; position: number }

export function savePlaying(value: Playing) {
  try { localStorage.setItem(storageKey, JSON.stringify({ ...value, at: Date.now() })); } catch { /* The next start opens Home. */ }
}
export function forgetPlaying() { try { localStorage.removeItem(storageKey); } catch { /* It also expires. */ } }

/** Reads it once: a video that the app cannot survive must not open again at every start. */
export function takePlaying(): Playing | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    forgetPlaying();
    const age = Date.now() - saved?.at, episode = (value: unknown) => value === undefined || Number.isInteger(value);
    if (!(age >= 0 && age < maxAge) || !Number.isFinite(saved.position) || saved.position < 0 || !episode(saved.season) || !episode(saved.episode)) return;
    if (![saved.mirror, saved.account, saved.translatorId, saved.content?.id, saved.content?.url, saved.content?.title].every(value => typeof value === 'string') || !['movie', 'series'].includes(saved.content.type)) return;
    return saved;
  } catch { return; }
}
