import type { Preferences } from './types';

const storageKey = 'rezka.preferences';
export const seekSteps = [5, 10, 15, 30];
export const subtitleSizes = ['small', 'normal', 'large', 'largest'] as const;
export const subtitlePositions = ['low', 'middle', 'high'] as const;

function choice<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? value as T : fallback;
}

export function readPreferences(): Preferences {
  let saved: Partial<Record<keyof Preferences, unknown>> = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {}; } catch { /* Start with the defaults. */ }
  return {
    quality: typeof saved.quality === 'string' ? saved.quality : 'max',
    translatorId: typeof saved.translatorId === 'string' ? saved.translatorId : '',
    subtitleId: typeof saved.subtitleId === 'string' ? saved.subtitleId : '',
    autoNext: saved.autoNext !== false,
    seekStep: choice(saved.seekStep, seekSteps, 10),
    subtitleSize: choice(saved.subtitleSize, subtitleSizes, 'normal'),
    subtitlePosition: choice(saved.subtitlePosition, subtitlePositions, 'low'),
  };
}

/** Throws when the device refuses to store the settings. */
export function savePreferences(value: Preferences) { localStorage.setItem(storageKey, JSON.stringify(value)); }
