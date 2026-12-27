import { create } from 'zustand';
import { api } from '../../api/client';
import type { EpisodeUpdate } from '../../api/types';
import { beginRequest, type ScreenRequest, useScreen } from '../../app/request';
import { focusContent, type Screen } from '../../app/router';
import { currentLanguage, t } from '../../i18n/i18n';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { openContent } from '../details/open';
import { onAccountChange } from '../session/sessionStore';

/** One load reads several pages of the site, so it is kept for a while. */
const FRESH_MS = 60 * 60 * 1000;

type UpdatesState = {
  items?: EpisodeUpdate[];
  /** There were too many bookmarks to check them all. */
  isPartial: boolean;
  scope: 'mine' | 'all';
};

export const useUpdates = create<UpdatesState>(() => ({ isPartial: false, scope: 'mine' }));
let updatedAt = 0;

export function forgetUpdates() {
  useUpdates.setState({ items: undefined });
}
onAccountChange(() => {
  useUpdates.setState({ items: undefined, scope: 'mine' });
});

async function loadUpdates(request: ScreenRequest) {
  useScreen.setState({ isLoading: true, error: '' });
  try {
    const { items, partial } = await api.call('newEpisodes', {}, { signal: request.signal });
    if (!request.isCurrent()) return;
    updatedAt = Date.now();
    useUpdates.setState({ items, isPartial: !!partial });
    useScreen.setState({ isLoading: false });
  } catch (error) {
    if (request.isCurrent()) useScreen.setState({ isLoading: false, error: errorText(error) });
  }
}

export async function retryUpdates() {
  await loadUpdates(beginRequest());
  await afterRender();
  if (document.activeElement === document.body) focusContent();
}

export const updatesScreen: Screen = {
  opensAt: '.error-box button,.update-row',
  prepare() {
    if (Date.now() - updatedAt >= FRESH_MS) forgetUpdates();
  },
  async load(request) {
    if (!useUpdates.getState().items) await loadUpdates(request);
  },
};

export function openUpdate({ id, url, title, season, episode }: EpisodeUpdate) {
  const progress = { id, url, season, episode, position: null, completed: false };
  void openContent({ id, url, title, type: 'series', progress });
}

const isoDate = (value: Date) =>
  [value.getFullYear(), value.getMonth() + 1, value.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

function dayLabel(date: string, now: Date) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date === isoDate(now)) return t('Today');
  if (date === isoDate(yesterday)) return t('Yesterday');
  const format = { weekday: 'long', day: 'numeric', month: 'long' } as const;
  const full = new Intl.DateTimeFormat(currentLanguage(), format).format(
    new Date(`${date}T12:00:00`),
  );
  return full.charAt(0).toUpperCase() + full.slice(1);
}

export function groupByDay(items: EpisodeUpdate[], now = new Date()) {
  return [...new Set(items.map((item) => item.date))].map((date) => ({
    date,
    label: dayLabel(date, now),
    items: items.filter((item) => item.date === date),
  }));
}
