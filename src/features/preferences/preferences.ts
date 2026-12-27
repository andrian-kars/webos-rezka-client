import { create } from 'zustand';
import type { Preferences } from '../../api/types';
import { t } from '../../i18n/i18n';

const STORAGE_KEY = 'rezka.preferences';
export const QUALITIES = ['4K', '2K', '1080p Ultra', '1080p', '720p', '480p', '360p'];
export const CARD_COUNTS = [4, 5, 6, 7];
const SEEK_STEPS = [5, 10, 15, 30];
const SUBTITLE_SIZES = ['small', 'normal', 'large', 'largest'] as const;
const SUBTITLE_POSITIONS = ['low', 'middle', 'high'] as const;

/** The choices that both the player and the settings screen offer. */
export function preferenceOptions() {
  const sizes = {
    small: t('Small'),
    normal: t('Normal'),
    large: t('Large'),
    largest: t('Largest'),
  };
  const positions = { low: t('Low'), middle: t('Middle'), high: t('High') };
  return {
    seekStep: SEEK_STEPS.map((value) => ({ value, label: t('{n} sec', { n: value }) })),
    subtitleSize: SUBTITLE_SIZES.map((value) => ({ value, label: sizes[value] })),
    subtitlePosition: SUBTITLE_POSITIONS.map((value) => ({ value, label: positions[value] })),
  };
}

const oneOf = <T>(value: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;
const text = (value: unknown, fallback = '') => (typeof value === 'string' ? value : fallback);
const flag = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback);

/** Stored data is untrusted, so whatever does not fit falls back to its default. */
function readPreferences(): Preferences {
  let saved: Partial<Record<keyof Preferences, unknown>> = {};
  try {
    saved = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as typeof saved | null) ?? {};
  } catch {
    // Start with the defaults.
  }
  return {
    quality: text(saved.quality, 'max'),
    translatorId: text(saved.translatorId),
    subtitleId: text(saved.subtitleId),
    autoNext: flag(saved.autoNext, true),
    seekStep: oneOf(saved.seekStep, SEEK_STEPS, 10),
    subtitleSize: oneOf(saved.subtitleSize, SUBTITLE_SIZES, 'normal'),
    subtitlePosition: oneOf(saved.subtitlePosition, SUBTITLE_POSITIONS, 'low'),
    cards: oneOf(saved.cards, CARD_COUNTS, 5),
    clock: flag(saved.clock, false),
    // Older TVs have slower graphics, so there it is off until turned on.
    backdrop: flag(saved.backdrop, import.meta.env.MODE !== 'older'),
    checkUpdates: flag(saved.checkUpdates, true),
    // The demo data stays as it is, so that tests do not depend on other sites.
    translate: flag(saved.translate, import.meta.env.VITE_FIXTURE !== '1'),
  };
}

type PreferencesState = Preferences & { isStored: boolean };

export const usePreferences = create<PreferencesState>(() => ({
  ...readPreferences(),
  isStored: true,
}));

export function currentPreferences(): Preferences {
  const { isStored: _, ...preferences } = usePreferences.getState();
  return preferences;
}

export function updatePreferences(change: Partial<Preferences>) {
  usePreferences.setState(change);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPreferences()));
    usePreferences.setState({ isStored: true });
  } catch {
    usePreferences.setState({ isStored: false });
  }
}
