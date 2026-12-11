import { reactive, ref } from 'vue';
import { api } from './api';
import type { Content, Rating } from './types';

// The site's lists have no ratings, so each title needs a request of its own. To stay gentle with the site, the app asks
// only for posters on the screen, one at a time with a pause, remembers the answers, and stops for a while when it gets an error.
const gap = 1000, pause = 600000, keep = 14 * 86400000, most = 3000;
const storageKey = 'rezka.ratings';
// An empty rating means that the site has none; a missing one, that it was not looked up.
type Found = { rezka?: string; imdb?: string; at: number };
type Job = { id: string; url: string; imdb: boolean };

function read(): [string, Found][] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]');
    const text = (value: unknown) => typeof value === 'string' ? value : undefined;
    return Array.isArray(saved) ? saved.filter(row => Array.isArray(row) && typeof row[0] === 'string' && typeof row[3] === 'number' && Date.now() - row[3] < keep)
      .map(row => [row[0], { rezka: text(row[1]), imdb: text(row[2]), at: row[3] }]) : [];
  } catch { return []; }
}
const found = reactive(new Map<string, Found>(read()));
const failed = reactive(new Set<string>());
export const ratingsPaused = ref(false);
export const ratingsOn = ref(true);

let saveTimer: ReturnType<typeof setTimeout> | undefined;
function save() {
  saveTimer = undefined;
  const rows = [...found].sort((a, b) => b[1].at - a[1].at).slice(0, most).map(([id, value]) => [id, value.rezka ?? null, value.imdb ?? null, value.at]);
  try { localStorage.setItem(storageKey, JSON.stringify(rows)); } catch { /* They are looked up again next time. */ }
}
function store(id: string, value: { rezka?: string; imdb?: string }) {
  found.set(id, { ...found.get(id), ...value, at: Date.now() });
  saveTimer ||= setTimeout(save, 3000);
}
/** Keeps the ratings that a title's own page gives. */
export function learnRatings(id: string, ratings: Rating[] = []) {
  if (!ratings.length) return;
  const score = (source: Rating['source']) => ratings.find(item => item.source === source)?.score.replace(',', '.') || '';
  store(id, { rezka: score('HDRezka'), imdb: score('IMDb') });
}

export const imdbRating = (id: string) => Number(found.get(id)?.imdb) || 0;
/** The text for a poster: HDRezka's rating or else IMDb's, or only IMDb's. */
export function posterRating(item: Content, imdb: boolean) {
  if (!ratingsOn.value) return '';
  const value = found.get(item.id);
  if (!imdb && (item.rating || value?.rezka)) return item.rating || value!.rezka!;
  return value?.imdb ? `IMDb ${value.imdb}` : '';
}
/** True when there is nothing more to ask about this title. */
export function ratingSettled(id: string, imdb: boolean) {
  const value = found.get(id);
  return failed.has(id) || !!value && (value.imdb !== undefined || !imdb && !!value.rezka);
}

const visible = new Map<Element, () => Job>();
let wanted: Job[] = [];
let running = false, failures = 0;
const observed = new WeakMap<Element, () => Job>();
const observer = new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    const job = observed.get(target);
    if (isIntersecting && job) visible.set(target, job); else visible.delete(target);
  }
  lookUpRatings();
});
export function watchCard(card: Element, job: () => Job) {
  observed.set(card, job); observer.observe(card);
  return () => { observer.unobserve(card); observed.delete(card); visible.delete(card); };
}
/** Looks up the IMDb rating of these titles, in place of those asked for before. */
export function wantImdb(items: Content[]) {
  wanted = items.map(({ id, url }) => ({ id, url, imdb: true }));
  lookUpRatings();
}

function nextJob() {
  for (const get of visible.values()) { const job = get(); if (!ratingSettled(job.id, job.imdb)) return job; }
  return wanted.find(job => !ratingSettled(job.id, true));
}
export function lookUpRatings() { if (!running) void work(); }
async function work() {
  running = true;
  try {
    while (ratingsOn.value && !ratingsPaused.value && !document.hidden && nextJob()) {
      await new Promise(resolve => setTimeout(resolve, gap));
      // The viewer may have moved on meanwhile.
      const job = nextJob();
      if (!job || document.hidden || !ratingsOn.value) continue;
      try { store(job.id, await api.call('rating', job.imdb ? job : { id: job.id, url: job.url })); failures = 0; }
      catch (error) {
        failed.add(job.id);
        const one = ['UNSUPPORTED_PROTOCOL', 'INVALID_INPUT'].includes((error as { code?: string }).code || '');
        if (one && ++failures < 3) continue;
        failures = 0; ratingsPaused.value = true;
        failed.delete(job.id);
        setTimeout(() => { ratingsPaused.value = false; lookUpRatings(); }, pause);
      }
    }
  } finally { running = false; }
}
document.addEventListener('visibilitychange', lookUpRatings);
