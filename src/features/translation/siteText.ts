// The site is in Russian. Its text is shown in the language of the interface: from the app's own list of words where it
// has them, then official titles from Wikidata, then machine translation. None of it asks the site for anything.
import { useSyncExternalStore } from 'react';
import { create } from 'zustand';
import type { Content } from '../../api/types';
import siteTerms from '../../data/site-terms.json';
import { currentLanguage, t, useLanguageStore } from '../../i18n/i18n';
import { readStored } from '../../lib/storage';
import { usePreferences } from '../preferences/preferences';

/** `none` is when it was not found, which is worth another look after a week. */
type Name = { uk?: string; en?: string; imdb?: string; none?: number };
type Titled = Pick<Content, 'title' | 'type'> &
  Partial<Pick<Content, 'url' | 'meta' | 'originalTitle' | 'imdb' | 'poster'>> & { year?: string };

const storageKey = 'rezka.texts';
const translator = 'https://translate.googleapis.com/translate_a/t';
const wikidata = 'https://query.wikidata.org/sparql';
/** Holds the line while a text is on its way, so that nothing jumps and no Russian flashes by. */
const blank = '\u00a0';
const words = new Map(Object.entries(siteTerms.words));
const countries = new Map<string, string[]>(Object.entries(siteTerms.countries));
const months = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

/** Follows the setting. While it is off, everything stays as the site has it. */
const isTranslating = () => usePreferences.getState().translate;
/** Goes up when a translation, a name or a poster arrives, so that what shows them renders again. */
const useArrivals = create(() => ({ version: 0 }));
const announce = () => {
  useArrivals.setState(({ version }) => ({ version: version + 1 }));
};
/** Found translations, by language and text. A failed one is the text itself. */
const texts = new Map<string, string>();
/** What Wikidata says about a title, or null when it could not be asked. */
const names = new Map<string, Name | null>();
const failedTexts = new Set<string>();
const missingPosters = new Set<string>();
/** Titles that are still being looked for under their English names, which may bring their original posters. */
const posterPending = new Set<string>();

// ---- Kept on the TV, so that each text is asked for once.
let storeTimer = 0;
function store() {
  clearTimeout(storeTimer);
  storeTimer = 0;
  try {
    const kept = [...texts]
      .filter(([key, value]) => value.length <= 200 && !failedTexts.has(key))
      .slice(-3000);
    localStorage.setItem(
      storageKey,
      JSON.stringify({ texts: kept, names: [...names].filter(([, value]) => value).slice(-3000) }),
    );
  } catch {
    /* Asked for again at the next start. */
  }
}
function storeSoon() {
  if (!storeTimer) storeTimer = window.setTimeout(store, 3000);
}
try {
  const saved = readStored(storageKey) as {
    texts?: [string, string][];
    names?: [string, Name][];
  } | null;
  for (const [key, value] of saved?.texts || [])
    if (typeof key === 'string' && typeof value === 'string') texts.set(key, value);
  for (const [key, value] of saved?.names || [])
    if (
      typeof key === 'string' &&
      value &&
      typeof value === 'object' &&
      !(Date.now() - (value.none ?? Date.now()) > 7 * 86400000)
    )
      names.set(key, value);
} catch {
  /* Start with nothing. */
}
window.addEventListener('pagehide', () => {
  if (storeTimer) store();
});

async function ask(url: string, body: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method: 'POST',
      body,
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    });
    if (!response.ok) throw new Error(String(response.status));
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---- Machine translation: all texts that a screen needs go in a few requests.
const textQueue = new Set<string>(),
  textsAsked = new Set<string>();
let textTimer = 0,
  textRequests = 0,
  textFailures = 0,
  textsPausedUntil = 0;
function askText(key: string) {
  if (textsAsked.has(key)) return;
  textsAsked.add(key);
  textQueue.add(key);
  if (!textTimer)
    textTimer = window.setTimeout(sendTexts, Math.max(30, textsPausedUntil - Date.now()));
}
function sendTexts() {
  textTimer = 0;
  while (textQueue.size && textRequests < 3 && Date.now() >= textsPausedUntil) {
    const target = [...textQueue][0].slice(0, 2),
      batch: string[] = [];
    let length = 0;
    for (const key of textQueue) {
      if (!key.startsWith(target + ':')) continue;
      if (batch.length && (batch.length >= 100 || length + key.length > 5000)) break;
      batch.push(key);
      length += key.length;
      textQueue.delete(key);
    }
    void translateBatch(target, batch);
  }
}
async function translate(target: string, list: string[]): Promise<string[]> {
  const result = await ask(
    `${translator}?client=gtx&sl=ru&tl=${target}&format=text`,
    list.map((text) => 'q=' + encodeURIComponent(text)).join('&'),
  );
  if (
    !Array.isArray(result) ||
    result.length !== list.length ||
    result.some((value) => typeof value !== 'string' || !value.trim())
  )
    throw new Error('Unexpected answer');
  return result as string[];
}
async function translateBatch(target: string, keys: string[]) {
  textRequests++;
  try {
    const result = await translate(
      target,
      keys.map((key) => key.slice(3)),
    );
    keys.forEach((key, index) => {
      failedTexts.delete(key);
      texts.set(key, result[index]);
    });
    textFailures = 0;
    storeSoon();
    announce();
  } catch {
    // The site's own text is better than none. It is tried again later, more and more rarely.
    textsPausedUntil = Date.now() + Math.min(30, 2 ** textFailures++) * 60000;
    for (const key of [...keys, ...textQueue]) {
      failedTexts.add(key);
      texts.set(key, key.slice(3));
      textsAsked.delete(key);
    }
    textQueue.clear();
    announce();
    window.setTimeout(
      () => [...failedTexts].slice(-200).forEach(askText),
      textsPausedUntil - Date.now(),
    );
  } finally {
    keys.forEach((key) => textsAsked.delete(key));
    textRequests--;
    if (textQueue.size && !textTimer) textTimer = window.setTimeout(sendTexts, 0);
  }
}

// ---- What needs no request.
/** Text without Cyrillic letters, or with Ukrainian ones, needs no translation. */
const isForeign = (text: string) =>
  /[а-яё]/i.test(text) &&
  !(currentLanguage() === 'uk' && /[іїєґ]/i.test(text) && !/[ыэъё]/i.test(text));
function date(day: number, month: number, year: number) {
  return new Intl.DateTimeFormat(currentLanguage(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(year, month, day, 12));
}
function ownText(text: string): string | undefined {
  const word = words.get(text),
    country = countries.get(text);
  if (word) return t(word);
  if (country) return country[currentLanguage() === 'uk' ? 1 : 0];
  const day = /^(\d{1,2}) ([а-я]+) (\d{4})(?: года?)?((?:, \d{1,2}:\d{2})?)$/i.exec(text),
    month = day ? months.indexOf(day[2].toLowerCase()) : -1;
  if (day && month >= 0) return date(Number(day[1]), month, Number(day[3])) + day[4];
  const minutes = /^(\d+) мин\.?$/i.exec(text);
  if (minutes) return t('{n} min', { n: minutes[1] });
  const episode = /^(?:Серия|Эпизод) (\d+)$/i.exec(text);
  if (episode) return t('Episode {n}', { n: episode[1] });
  return /^(\d+\+) /.exec(text)?.[1] || /^((?:19|20)\d{2}) год$/i.exec(text)?.[1];
}

/** A text of the site in the language of the interface. A space that keeps its place while it is on its way. */
export function siteText(value: string | undefined): string {
  const text = value?.trim() || '';
  if (!isTranslating()) return text === 'Кинопоиск' ? t('Kinopoisk') : text;
  if (!isForeign(text)) return text;
  const own = ownText(text);
  if (own !== undefined) return own;
  const key = `${currentLanguage()}:${text}`,
    found = texts.get(key);
  if (found !== undefined) return found;
  askText(key);
  return Date.now() < textsPausedUntil ? text : blank;
}
/** The line under a title, such as "2022 - ..., Греция, Драмы". */
export function siteMeta(value: string | undefined): string {
  if (!isTranslating() || !value) return value || '';
  return value
    .replace(/\s*-\s*\.\.\./g, '–…')
    .split(/(,\s*|\s+·\s+)/)
    .map((part, index) => (index % 2 ? part : siteText(part)))
    .join('');
}

// ---- Official titles. Machine translation cannot know that "Во все тяжкие" is "Breaking Bad".
type Lookup = { key: string; title: string; year: number; series: boolean; imdb?: string };
const nameQueue = new Map<string, Lookup>(),
  namesAsked = new Set<string>(),
  idsAsked = new Set<string>();
let nameTimer = 0,
  nameRequest = false,
  namesPausedUntil = 0;
const shortTitle = (title: string) => title.split(' / ')[0].trim();
const isLatin = (text: string | undefined) =>
  !!text && /[a-z]/i.test(text) && !/[а-яёіїєґ]/i.test(text);
// The address has the first year, the same one wherever the title is met.
const yearOf = (item: Titled) =>
  Number(
    /-((?:19|20)\d{2})(?:-latest)?\.html$/.exec(item.url || '')?.[1] ||
      /(?:19|20)\d{2}/.exec(item.meta || item.year || '')?.[0] ||
      0,
  );

const nameKey = (item: Titled) => `${shortTitle(item.title)}|${yearOf(item)}`;
function nameOf(item: Titled): Name | null | undefined {
  if (!isTranslating() || item.type === 'collection') return null;
  const title = shortTitle(item.title),
    year = yearOf(item),
    key = nameKey(item),
    known = names.get(key);
  // A title's own page gives its IMDb number, which leaves no doubt.
  const byId = !!item.imdb && known?.imdb !== item.imdb && !idsAsked.has(key);
  if (known !== undefined && !byId) return known;
  if ((!year && !item.imdb) || Date.now() < namesPausedUntil) return known || null;
  if (byId || !namesAsked.has(key)) {
    namesAsked.add(key);
    if (byId) idsAsked.add(key);
    nameQueue.set(key, { key, title, year, series: item.type === 'series', imdb: item.imdb });
    if (!nameTimer && !nameRequest) nameTimer = window.setTimeout(sendNames, 30);
    // A slow answer does not keep the title from being shown; it is put right when it comes.
    window.setTimeout(() => {
      if (names.get(key) === undefined) names.set(key, null);
      posterPending.delete(key);
      announce();
    }, 2500);
  }
  return known;
}
/** The site often writes е for ё and a full stop for a colon. */
function spellings(title: string) {
  const result = new Set([title, title.replace('. ', ': ')]);
  for (let index = 0; index < title.length; index++)
    if (title[index] === 'е') result.add(`${title.slice(0, index)}ё${title.slice(index + 1)}`);
  return [...result];
}
const smallWords = new Set([
  'a',
  'an',
  'the',
  'of',
  'in',
  'on',
  'at',
  'to',
  'for',
  'and',
  'or',
  'from',
  'with',
  'by',
]);
/** A translation says "Blue planet 2" where the film is "Blue Planet II", and often loses a leading "The". */
function englishSpellings(title: string) {
  const capital = title
    .replace('. ', ': ')
    .split(' ')
    .map((word, index, all) =>
      index && !all[index - 1].endsWith(':') && smallWords.has(word.toLowerCase())
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
  const number = /^(.*) ([2-5])$/.exec(capital),
    result = [title, capital];
  if (number) result.push(`${number[1]} ${['II', 'III', 'IV', 'V'][Number(number[2]) - 2]}`);
  return [
    ...new Set([
      ...result,
      ...result.map((text) =>
        /^The /.test(text) ? text.charAt(4).toUpperCase() + text.slice(5) : 'The ' + text,
      ),
    ]),
  ];
}
type Row = Record<string, { value: string } | undefined>;
async function query(values: string, where: string): Promise<Row[]> {
  const labels = ['uk', 'en', 'mul']
    .map((code) => `OPTIONAL { ?item rdfs:label ?${code} . FILTER(LANG(?${code}) = "${code}") }`)
    .join(' ');
  const result = (await ask(
    wikidata,
    'format=json&query=' +
      encodeURIComponent(
        `SELECT * WHERE { hint:Query hint:optimizer "None" . VALUES ${values} ${where} ${labels} }`,
      ),
  )) as { results: { bindings: Row[] } };
  return result.results.bindings;
}
function nameFrom(row: Row): Name {
  const uk = row.uk?.value,
    en = row.en?.value || row.mul?.value,
    imdb = row.imdb?.value;
  return {
    ...(uk && !/[ыэъё]/i.test(uk) ? { uk } : {}),
    ...(isLatin(en) ? { en } : {}),
    ...(imdb && /^tt\d+$/.test(imdb) ? { imdb } : {}),
  };
}
const dated =
  '{ ?item rdfs:label ?title } UNION { ?item skos:altLabel ?title } ?item wdt:P345 ?imdb . { ?item wdt:P577 ?date } UNION { ?item wdt:P580 ?date . BIND(1 AS ?series) }';
function queryTitles(titles: string[], codes: string[]) {
  const values = [...new Set(titles)]
    .map((title) => codes.map((code) => `${JSON.stringify(title)}@${code}`).join(' '))
    .join(' ');
  return query(`?title { ${values} }`, dated);
}
/** For titles whose Russian name Wikidata lacks. A name that went through translation has to match in kind as well. */
async function findByEnglish(items: Lookup[]) {
  try {
    const english = await translate(
      'en',
      items.map((item) => item.title),
    );
    const spelled = english.map(englishSpellings);
    const rows = await queryTitles(([] as string[]).concat(...spelled), ['en', 'mul']);
    items.forEach((item, index) => {
      if (!idsAsked.has(item.key))
        names.set(item.key, pickName(item, rows, spelled[index], true) || { none: Date.now() });
    });
    storeSoon();
  } catch {
    /* The next start tries again. */
  }
  items.forEach((item) => posterPending.delete(item.key));
  announce();
}
async function sendNames() {
  nameTimer = 0;
  nameRequest = true;
  const batch = [...nameQueue.values()].slice(0, 40),
    byId = batch.filter((item) => item.imdb),
    byTitle = batch.filter((item) => !item.imdb);
  batch.forEach((item) => nameQueue.delete(item.key));
  try {
    const [ids, rows] = await Promise.all([
      byId.length
        ? query(
            `?imdb { ${byId.map((item) => JSON.stringify(item.imdb)).join(' ')} }`,
            '?item wdt:P345 ?imdb .',
          )
        : [],
      byTitle.length
        ? queryTitles(([] as string[]).concat(...byTitle.map((item) => spellings(item.title))), [
            'ru',
          ])
        : [],
    ]);
    for (const item of byId) {
      const row = ids.find((row) => row.imdb?.value === item.imdb);
      names.set(item.key, { ...(row ? nameFrom(row) : {}), imdb: item.imdb });
    }
    const unknown: Lookup[] = [];
    for (const item of byTitle) {
      if (idsAsked.has(item.key)) continue;
      const name = pickName(item, rows, spellings(item.title), false);
      if (!name) {
        posterPending.add(item.key);
        unknown.push(item);
      }
      names.set(item.key, name);
    }
    if (unknown.length) void findByEnglish(unknown);
    storeSoon();
    announce();
  } catch {
    namesPausedUntil = Date.now() + 5 * 60000;
    for (const { key } of [...batch, ...nameQueue.values()]) {
      if (!names.get(key)) names.set(key, null);
      namesAsked.delete(key);
      idsAsked.delete(key);
    }
    nameQueue.clear();
    announce();
  }
  nameRequest = false;
  if (nameQueue.size) nameTimer = window.setTimeout(sendNames, 200);
}
/** Only a sure match: the same title within a year, and one such film or series. */
function pickName(item: Lookup, rows: Row[], spelled: string[], sameKind: boolean): Name | null {
  const titles = new Set(spelled);
  const near = rows
    .filter((row) => titles.has(row.title!.value))
    .map((row) => ({ row, off: Math.abs(Number(row.date?.value.slice(0, 4)) - item.year) }))
    .filter(({ off }) => off <= 1);
  const best = Math.min(...near.map(({ off }) => off));
  let found = near.filter(({ off }) => off === best).map(({ row }) => row);
  const different = () => new Set(found.map((row) => row.item!.value)).size > 1;
  if (sameKind || different()) found = found.filter((row) => !!row.series === item.series);
  return !found.length || different() ? null : nameFrom(found[0]);
}

/** A film's or series' title: the official one where it is known. */
export function siteTitle(item: Titled): string {
  if (!isTranslating()) return item.title;
  if (item.type === 'collection') return siteText(item.title);
  const title = shortTitle(item.title),
    original = item.originalTitle && shortTitle(item.originalTitle),
    name = nameOf(item);
  // The IMDb list has English titles, which may have an official Ukrainian one.
  if (!isForeign(title)) return (item.imdb && name?.[currentLanguage()]) || title;
  if (currentLanguage() === 'en' && isLatin(original)) return original!;
  const official = name?.[currentLanguage()];
  if (official) return official;
  const translated = siteText(title);
  return name === undefined ? blank : translated;
}
const originalPoster = (imdb: string) => `https://images.metahub.space/poster/medium/${imdb}/img`;
/** The original poster where there is one, as the site's often has the Russian title on it. Undefined while that is being looked up. */
export function sitePoster(item: Titled): string | undefined {
  const name = nameOf(item);
  if (item.poster && (name === undefined || (name === null && posterPending.has(nameKey(item)))))
    return undefined;
  return name?.imdb && !missingPosters.has(name.imdb) ? originalPoster(name.imdb) : item.poster;
}
/** Goes back to the site's own poster. False when that is the one that failed. */
export function posterFailed(src: string): boolean {
  const imdb = /\/(tt\d+)\/img$/.exec(src)?.[1];
  if (!imdb || !src.startsWith('https://images.metahub.space/')) return false;
  missingPosters.add(imdb);
  announce();
  return true;
}

const site = { text: siteText, meta: siteMeta, title: siteTitle, poster: sitePoster };
/** The functions above for components: they render again when a translation arrives. */
export function useSite() {
  useLanguageStore();
  useArrivals();
  usePreferences((state) => state.translate);
  return site;
}
/** One such text. The component renders again only when this very text changes, which matters for long lists. */
export function useSiteValue<T extends string | undefined>(read: () => T): T {
  return useSyncExternalStore(subscribe, read);
}
function subscribe(onChange: () => void) {
  const stops = [
    useLanguageStore.subscribe(onChange),
    useArrivals.subscribe(onChange),
    usePreferences.subscribe(onChange),
  ];
  return () => {
    stops.forEach((stop) => {
      stop();
    });
  };
}
