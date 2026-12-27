import type { Route } from '../../app/routes';
import genreData from '../../data/genres.json';
import { currentLanguage, t } from '../../i18n/i18n';

export const categories = [
  { id: 'films', label: 'Films', icon: 'film' },
  { id: 'series', label: 'Series', icon: 'series' },
  { id: 'cartoons', label: 'Cartoons', icon: 'cartoons' },
  { id: 'animation', label: 'Anime', icon: 'anime' },
] as const;

/** Also those that only search results have. */
export const categoryNames: Record<string, string> = {
  ...Object.fromEntries(categories.map(({ id, label }) => [id, label])),
  show: 'TV shows',
};

export function genreOptions(category: string | undefined) {
  const byCategory: Record<string, string[] | undefined> = genreData.categories;
  const names: Record<string, string> = genreData.names;
  const genres = (byCategory[category ?? ''] ?? [])
    .map((value) => ({ value, label: t(names[value]) }))
    .sort((a, b) => a.label.localeCompare(b.label, currentLanguage()));
  return [{ value: '', label: t('All genres') }, ...genres];
}

export type Sort = NonNullable<Route['sort']>;
export function sortOptions({ category, collection }: Route): { value: Sort; label: string }[] {
  const hasTop = !collection && (!category || category === 'films');
  return [
    { value: 'new', label: t('Recently added') },
    { value: 'popular', label: t('Popular') },
    ...(hasTop ? [{ value: 'imdb' as const, label: t('Best of all time (IMDb)') }] : []),
    { value: 'watching', label: t('Watching now') },
    { value: 'soon', label: t('Coming soon') },
    ...(category ? [{ value: 'best' as const, label: t('Best') }] : []),
  ];
}

const FIRST_YEAR = 1930;
export function yearOptions() {
  const years = [{ value: 0, label: t('All years') }];
  for (let year = new Date().getFullYear(); year >= FIRST_YEAR; year--) {
    years.push({ value: year, label: String(year) });
  }
  return years;
}
