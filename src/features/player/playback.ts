import type { Episode, SaveProgress, StreamVariant, Thumbnail } from '../../api/types';

/* Quality */

type Quality = Pick<StreamVariant, 'id'> & Partial<StreamVariant>;

export function qualityPreference(variant: Quality): string {
  const name = variant.label || variant.id.replace(/:\d+$/, '');
  const height = variant.height || Number(/(\d{3,4})p?/.exec(name)?.[1]);
  if (!height) return name;
  const quality = height === 2160 ? '4K' : height === 1440 ? '2K' : `${height}p`;
  return `${quality}${/\bultra\b/i.test(name) ? ' Ultra' : ''}`;
}

function qualityHeight(variant: Quality): number {
  const preference = qualityPreference(variant);
  const height = variant.height || Number(/(\d{3,4})p?/.exec(preference)?.[1]);
  if (height) return height;
  const k = /\b([24])k\b/i.exec(preference)?.[1];
  return k === '4' ? 2160 : k === '2' ? 1440 : 0;
}

const isUltra = (variant: Quality) => Number(/\bultra\b/i.test(variant.label ?? ''));

/** Highest first. */
export const qualityOrder = (a: Quality, b: Quality) =>
  qualityHeight(b) - qualityHeight(a) || isUltra(b) - isUltra(a);

export function findVariant<T extends Quality>(variants: T[], preference: string): T | null {
  const name = preference.replace(/\s*·\s*(?:HLS|MP4)\s*$/i, '');
  const exact = variants.find((item) =>
    [item.id, item.label].some((value) => value === preference || value === name),
  );
  if (exact) return exact;
  const resolution = /(\d{3,4})p?/.exec(name)?.[1];
  const quality = resolution ? qualityPreference({ id: name, height: Number(resolution) }) : name;
  const sorted = [...variants].sort(qualityOrder);
  return sorted.find((item) => qualityPreference(item) === quality) ?? null;
}

export function selectVariant<T extends Quality>(variants: T[], preference = 'max'): T | null {
  const wanted = preference === 'max' ? null : findVariant(variants, preference);
  return wanted ?? [...variants].sort(qualityOrder)[0] ?? null;
}

/* Picture */

export function videoRectangle(
  sourceWidth: number,
  sourceHeight: number,
  availableWidth: number,
  availableHeight: number,
  fit: 'contain' | 'cover' = 'contain',
) {
  const viewWidth = Number.isFinite(availableWidth) ? Math.max(0, availableWidth) : 0;
  const viewHeight = Number.isFinite(availableHeight) ? Math.max(0, availableHeight) : 0;
  if (![sourceWidth, sourceHeight].every((value) => Number.isFinite(value) && value > 0)) {
    return { left: 0, top: 0, width: viewWidth, height: viewHeight };
  }
  const contain = Math.min(viewWidth / sourceWidth, viewHeight / sourceHeight);
  const cover = Math.max(viewWidth / sourceWidth, viewHeight / sourceHeight);
  const hasSameRatio =
    viewWidth > 0 &&
    viewHeight > 0 &&
    Math.abs(sourceWidth / sourceHeight / (viewWidth / viewHeight) - 1) <= 0.01;
  // A picture that already fills the screen has black bars of its own, so it is enlarged.
  const scale = fit === 'contain' ? contain : hasSameRatio ? contain * 1.25 : cover;
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { left: (viewWidth - width) / 2, top: (viewHeight - height) / 2, width, height };
}

/* Seeking */

export function seekPosition(
  position: number,
  duration: number,
  direction: number,
  heldMs = 0,
  seekStep = 10,
): number {
  if (!Number.isFinite(duration) || duration <= 0) return position;
  const speed = heldMs >= 6000 ? 12 : heldMs >= 3000 ? 6 : heldMs >= 1000 ? 3 : 1;
  return Math.min(duration, Math.max(0, position + direction * seekStep * speed));
}

/**
 * Keeps the position shown on the timeline ahead of a video that is still seeking, and sends the
 * video one seek at a time. `request` and `observe` return the seek to make now, if any.
 */
export function createSeekState(start = 0) {
  let value = start;
  let confirmed = start;
  let desired: number | null = null;
  let applied: number | null = null;
  let held = false;

  return {
    position: () => value,
    pending: () => desired !== null,
    reset(position = 0) {
      value = confirmed = position;
      desired = applied = null;
      held = false;
    },
    hold(active: boolean) {
      held = active;
      if (!held && applied === null && desired !== null) {
        value = confirmed;
        desired = null;
      }
    },
    request(target: number): number | null {
      if (!Number.isFinite(target)) return null;
      value = desired = target;
      if (applied !== null) return null;
      applied = target;
      return target;
    },
    observe(position: number, seeking = false, settled = false): number | null {
      if (!Number.isFinite(position)) return null;
      if (desired === null) {
        if (!held) value = position;
        return null;
      }
      if (applied === null || seeking || !settled) return null;
      confirmed = position;
      if (desired !== applied) {
        applied = desired;
        return applied;
      }
      applied = null;
      if (!held) {
        value = position;
        desired = null;
      }
      return null;
    },
  };
}

/** The site does not mark the credits, so they are taken to be the last 5%, at most 3 minutes. */
export const nearEnd = (position: number, duration: number) =>
  position > 0 && duration > 0 && duration - position <= Math.min(180, duration * 0.05);

/** The picture for a moment on the timeline: the last one that starts by then. */
export function thumbnailAt<T extends Pick<Thumbnail, 'start'>>(
  items: T[],
  time: number,
): T | null {
  let found: T | null = null;
  for (const item of items) {
    if (item.start <= time && (!found || item.start >= found.start)) found = item;
  }
  return found;
}

/* Episodes */

function episodeAt(episodes: Episode[], season?: number, episode?: number, by = 0): Episode | null {
  const sorted = [...episodes].sort((a, b) => a.season - b.season || a.episode - b.episode);
  const index = sorted.findIndex((item) => item.season === season && item.episode === episode);
  return index < 0 ? null : (sorted[index + by] ?? null);
}

export const nextEpisode = (episodes: Episode[], season?: number, episode?: number) =>
  episodeAt(episodes, season, episode, 1);
export const previousEpisode = (episodes: Episode[], season?: number, episode?: number) =>
  episodeAt(episodes, season, episode, -1);

/* Watch positions on their way to the service */

export type SaveState = {
  status: 'idle' | 'pending' | 'synced' | 'failed';
  count: number;
  error?: unknown;
};
export type ProgressQueue = ReturnType<typeof createProgressQueue>;

/**
 * Writes positions one after another and keeps only the latest for each title. After a failure it
 * stops, and `retry` goes on with what is left.
 */
export function createProgressQueue(
  write: (value: SaveProgress) => Promise<unknown>,
  onChange: (state: SaveState) => void = () => undefined,
) {
  const waiting = new Map<string, SaveProgress>();
  let active: SaveProgress | null = null;
  let running: Promise<void> | null = null;
  let isBlocked = false;

  const isEpisode = ({ season = 0, episode = -1 }: SaveProgress) =>
    Number.isInteger(season) && season >= 1 && Number.isInteger(episode) && episode >= 0;
  const keyOf = (item: SaveProgress) =>
    isEpisode(item) ? item.id : `${item.id}:${item.translatorId ?? ''}`;
  const capturedAt = (item: SaveProgress) =>
    Date.parse(item.updatedAt ?? '') || Number((item.saveId ?? '').split('-')[0]) || 0;

  const pending = () => {
    const result = new Map<string, SaveProgress>(active ? [[keyOf(active), active]] : []);
    for (const [key, value] of waiting) result.set(key, value);
    return [...result.values()];
  };
  const notify = (status: SaveState['status'], error?: unknown) => {
    onChange({ status, error, count: pending().length });
  };

  async function drain() {
    while (!isBlocked) {
      const [entry] = waiting;
      if (!entry) break;
      const [key, value] = entry;
      waiting.delete(key);
      active = value;
      notify('pending');
      try {
        await write(value);
      } catch (error) {
        // A newer position may have arrived meanwhile, and it stays.
        if (!waiting.has(key)) waiting.set(key, value);
        active = null;
        isBlocked = true;
        notify('failed', error);
        return;
      }
      active = null;
    }
    if (!isBlocked) notify('synced');
  }

  function start(): Promise<void> {
    if (!running && !isBlocked) {
      running = drain().finally(() => {
        running = null;
      });
    }
    return running ?? Promise.resolve();
  }

  return {
    enqueue(value: SaveProgress) {
      waiting.set(keyOf(value), { ...value });
      notify(isBlocked ? 'failed' : 'pending');
      void start();
    },
    pending,
    idle: () => running ?? Promise.resolve(),
    retry() {
      isBlocked = false;
      return start();
    },
    restore(values: SaveProgress[]) {
      for (const value of [...values].sort((a, b) => capturedAt(a) - capturedAt(b))) {
        waiting.set(keyOf(value), value);
      }
      isBlocked = waiting.size > 0;
      notify(isBlocked ? 'failed' : 'idle');
    },
    clear() {
      waiting.clear();
      isBlocked = false;
      notify(active ? 'pending' : 'idle');
    },
  };
}
