import type { Content } from '../../api/types';

/** What the player shows right now, kept because the TV may close the app while another is open. */
export type LastPlayed = {
  mirror: string;
  account: string;
  content: Content;
  translatorId: string;
  season?: number;
  episode?: number;
  position: number;
};

const STORAGE_KEY = 'rezka.playing';
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function saveLastPlayed(value: LastPlayed) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...value, at: Date.now() }));
  } catch {
    // The next start opens Home.
  }
}

export function forgetLastPlayed() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // It also expires.
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isEpisodeNumber = (value: unknown) => value === undefined || Number.isInteger(value);

/** Reads it once: a video that the app cannot survive must not open again at every start. */
export function takeLastPlayed(): LastPlayed | undefined {
  let saved: unknown;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
  } catch {
    return undefined;
  }
  forgetLastPlayed();
  if (!isRecord(saved) || !isRecord(saved.content)) return undefined;
  const { at, position, season, episode, mirror, account, translatorId, content } = saved;
  const age = Date.now() - Number(at);
  if (!(age >= 0 && age < MAX_AGE_MS)) return undefined;
  if (typeof position !== 'number' || !Number.isFinite(position) || position < 0) return undefined;
  if (!isEpisodeNumber(season) || !isEpisodeNumber(episode)) return undefined;
  const texts = [mirror, account, translatorId, content.id, content.url, content.title];
  if (!texts.every((value) => typeof value === 'string')) return undefined;
  if (content.type !== 'movie' && content.type !== 'series') return undefined;
  return saved as unknown as LastPlayed;
}
