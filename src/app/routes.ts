import type { CatalogSort } from '../api/types';

export type RouteName =
  | 'home'
  | 'search'
  | 'catalog'
  | 'collections'
  | 'updates'
  | 'details'
  | 'person'
  | 'bookmarks'
  | 'continue'
  | 'settings'
  | 'profile';

export type Route = {
  name: RouteName;
  title: string;
  category?: string;
  collection?: string;
  genre?: string;
  sort?: CatalogSort;
  year?: number;
  /** A list of bookmarks; without it, all of them. */
  list?: string;
  url?: string;
};

export const HOME: Route = { name: 'home', title: 'Home' };
export const PROFILE: Route = { name: 'profile', title: 'Profile' };
export const SETTINGS: Route = { name: 'settings', title: 'Settings' };

/** What a screen shows, so that two routes with the same key are the same place. */
export function routeKey({ name, category, collection, genre, sort, year, list, url }: Route) {
  if (name === 'bookmarks') return `${name}:${list ?? ''}`;
  if (name === 'catalog') {
    const place = [collection ?? category, genre ?? '', sort ?? 'new', year ?? ''];
    return `${name}:${place.join('/')}`;
  }
  return `${name}:${url ?? ''}`;
}
