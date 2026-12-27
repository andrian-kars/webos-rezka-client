import type { Content } from '../../api/types';
import genreData from '../../data/genres.json';
import { currentLanguage, t } from '../../i18n/i18n';
import { categoryNames } from '../browse/categories';

export type Facet = 'category' | 'genre' | 'year';
export type Filters = Record<Facet, string>;

export const noFilters: Filters = { category: '', genre: '', year: '' };
export const facetNames = Object.keys(noFilters) as Facet[];

const genreNames: Record<string, string | undefined> = genreData.names;
const partsOf = (item: Content) => new URL(item.url).pathname.split('/');

export function categoryOf(item: Content) {
  const id = partsOf(item)[1];
  return id in categoryNames ? id : '';
}
export const categoryLabel = (id: string) => t(categoryNames[id]);

/** Results are filtered here, by what their links and descriptions say: the site has no such filters. */
const facets: Record<
  Facet,
  { label: string; all: string; of: (item: Content) => string; name: (value: string) => string }
> = {
  category: { label: 'Type', all: 'All types', of: categoryOf, name: categoryLabel },
  genre: {
    label: 'Genre',
    all: 'All genres',
    of: (item) => {
      const parts = partsOf(item);
      return parts.length > 3 && parts[2] in genreNames ? parts[2] : '';
    },
    name: (value) => t(genreNames[value] ?? value),
  },
  year: {
    label: 'Year',
    all: 'All years',
    of: (item) => /(?:19|20)\d{2}/.exec(item.meta ?? '')?.[0] ?? '',
    name: (value) => value,
  },
};

const matches = (item: Content, filters: Filters, except?: Facet) =>
  facetNames.every(
    (name) => name === except || !filters[name] || facets[name].of(item) === filters[name],
  );

export const filterCards = (cards: Content[], filters: Filters) =>
  facetNames.some((name) => filters[name]) ? cards.filter((item) => matches(item, filters)) : cards;

const valuesOf = (cards: Content[], name: Facet) =>
  new Set(cards.map(facets[name].of).filter(Boolean));

/** The filters that make a difference for these results, with the values that lead to some. */
export function facetOptions(cards: Content[], filters: Filters) {
  return facetNames
    .filter((name) => valuesOf(cards, name).size > 1)
    .map((name) => {
      const { label, all, name: nameOf } = facets[name];
      const values = valuesOf(
        cards.filter((item) => matches(item, filters, name)),
        name,
      );
      if (filters[name]) values.add(filters[name]);
      const options = [...values]
        .map((value) => ({ value, label: nameOf(value) }))
        .sort((a, b) =>
          name === 'year'
            ? Number(b.value) - Number(a.value)
            : a.label.localeCompare(b.label, currentLanguage()),
        );
      return { name, label: t(label), options: [{ value: '', label: t(all) }, ...options] };
    });
}
