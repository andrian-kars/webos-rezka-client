import { api, ApiError } from '../../api/client';
import type { Content, Page } from '../../api/types';
import { t } from '../../i18n/i18n';
import { readStored, store } from '../../lib/storage';
import { currentStatus } from '../session/sessionStore';

/**
 * The best films of all time by their IMDb rating. The site has no such list, and asking it for the
 * rating of each title would cost a request a title. So the ranking comes from elsewhere, and the
 * site is asked only for the film that the viewer opens.
 */
export type TopFilm = {
  imdb: string;
  title: string;
  original?: string;
  year: number;
  rating: number;
};

/** The first is made anew each week from IMDb's own data files; the second stands in for it. */
export const TOP_SOURCES = [
  'https://raw.githubusercontent.com/offrogerr/roleta-filmes-dataset/HEAD/top250_imdb.json',
  'https://raw.githubusercontent.com/mmdju/imdb-top250-api/999da7b5bf3e848fcbc39d85901a6805452da10d/src/fallback.json',
];
const LIST_KEY = 'rezka.top';
const FOUND_KEY = 'rezka.top.found';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const PER_PAGE = 36;
/** Films in Russian are left out here too. The second source does not give the language. */
const RUSSIAN = new Set(['tt0091251', 'tt0079944', 'tt0060107']);

type Row = Partial<Record<string, unknown>> | null;
function readFilm(row: Row): TopFilm | undefined {
  const imdb = row?.imdbId ?? row?.id;
  const title = row?.titulo ?? row?.title;
  const original = row?.tituloOriginal;
  const year = Number(row?.ano ?? row?.year);
  const rating = Number(row?.notaImdb ?? row?.rating);
  if (typeof imdb !== 'string' || !/^tt\d{5,12}$/.test(imdb)) return undefined;
  if (typeof title !== 'string' || !title.trim() || title.length > 200) return undefined;
  if (!(year > 1880 && year < 2200) || !(rating > 0 && rating <= 10)) return undefined;
  if (row?.idiomaOriginal === 'ru' || RUSSIAN.has(imdb)) return undefined;
  const isOther = typeof original === 'string' && original !== title && original.length <= 200;
  return { imdb, title, ...(isOther ? { original } : {}), year, rating };
}

export function readFilms(data: unknown): TopFilm[] {
  if (!Array.isArray(data)) return [];
  const films = (data as Row[]).map(readFilm).filter((film) => film !== undefined);
  return [...new Map(films.map((film) => [film.imdb, film])).values()];
}

async function download(url: string, signal: AbortSignal): Promise<TopFilm[]> {
  const controller = new AbortController();
  const abort = () => {
    controller.abort();
  };
  const timer = setTimeout(abort, 15000);
  signal.addEventListener('abort', abort);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    const films = response.ok ? readFilms(await response.json()) : [];
    // Anything much shorter is not the list.
    if (films.length < 100) throw new Error('Unexpected answer');
    return films;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

type Kept = { at: number; films: TopFilm[] };
let kept: Kept | undefined;
function keptList(): Kept | undefined {
  if (kept) return kept;
  const saved = readStored(LIST_KEY) as Partial<Kept> | null;
  if (typeof saved?.at === 'number' && Array.isArray(saved.films) && saved.films.length) {
    kept = { at: saved.at, films: saved.films };
  }
  return kept;
}

async function topFilms(signal: AbortSignal): Promise<TopFilm[]> {
  const known = keptList();
  const age = Date.now() - (known?.at ?? -Infinity);
  if (known && age >= 0 && age < WEEK_MS) return known.films;
  for (const url of TOP_SOURCES) {
    try {
      kept = { at: Date.now(), films: await download(url, signal) };
      store(LIST_KEY, kept);
      return kept.films;
    } catch {
      if (signal.aborted) throw new ApiError('ABORTED', t('Request cancelled.'));
    }
  }
  // A list from last month is still a good one.
  if (known) return known.films;
  throw new ApiError('NETWORK', t('The IMDb list could not be loaded.'), true);
}

const asCard = ({ imdb, title, original, year, rating }: TopFilm): Content => ({
  id: imdb,
  // Not known until the film is opened.
  url: '',
  title,
  originalTitle: original,
  type: 'movie',
  meta: String(year),
  rating: rating.toFixed(1),
  imdb,
  poster: `https://images.metahub.space/poster/medium/${imdb}/img`,
});

export async function topFilmsPage(page: number, signal: AbortSignal): Promise<Page> {
  const films = await topFilms(signal);
  const end = page * PER_PAGE;
  return { items: films.slice(end - PER_PAGE, end).map(asCard), page, hasMore: end < films.length };
}

/* The film on the site */

const plain = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** Only a sure match: a film with this very title, from that year or the one beside it. */
export function matchFilm(film: TopFilm, items: Content[]): Content | undefined {
  const wanted = new Set([film.title, film.original ?? film.title].map(plain));
  const close = items
    .filter((item) => item.type === 'movie')
    .map((item) => {
      const year = Number(/(?:19|20)\d{2}/.exec(item.meta ?? '')?.[0]);
      const names = [item.title, ...(item.originalTitle ?? '').split(' / '), item.originalTitle];
      return { item, off: Math.abs(year - film.year), names };
    })
    .filter(({ off, names }) => off <= 1 && names.some((name) => name && wanted.has(plain(name))));
  return close.sort((a, b) => a.off - b.off).at(0)?.item;
}

type Found = { mirror?: string; films: Record<string, Content | undefined> };
function foundFilms(): Found {
  const mirror = currentStatus()?.mirror;
  const saved = readStored(FOUND_KEY) as Found | null;
  // An address is good for one mirror only.
  return saved?.mirror === mirror && saved?.films ? saved : { mirror, films: {} };
}
/** Films the site does not have, so that opening one again asks for nothing. */
const missing = new Set<string>();

/** The film on the site, if it was opened before. */
export const knownOnSite = (imdb: string) => foundFilms().films[imdb];

/** Looks for the film on the site: one small request, or two when it has another original title. */
export async function findOnSite(imdb: string, signal: AbortSignal): Promise<Content> {
  const known = knownOnSite(imdb);
  if (known) return known;
  const film = keptList()?.films.find((item) => item.imdb === imdb);
  if (film && !missing.has(imdb)) {
    for (const query of [film.title, film.original]) {
      if (!query) continue;
      const { items } = await api.call('suggest', { query }, { signal });
      const match = matchFilm(film, items);
      if (!match) continue;
      const found = foundFilms();
      store(FOUND_KEY, { ...found, films: { ...found.films, [imdb]: match } });
      return match;
    }
    missing.add(imdb);
  }
  throw new ApiError('NOT_FOUND', t('This film was not found on the site.'));
}
