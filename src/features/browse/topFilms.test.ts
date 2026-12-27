import { describe, expect, test } from 'vitest';
import type { Content } from '../../api/types';
import { matchFilm, readFilms } from './topFilms';

const lion = { imdb: 'tt0110357', title: 'The Lion King', year: 1994, rating: 8.5 };
const item = (id: string, originalTitle: string, meta: string, rest = {}): Content => ({
  id,
  url: `https://site.test/films/drama/${id}-x.html`,
  title: 'Назва',
  originalTitle,
  meta,
  type: 'movie',
  ...rest,
});

describe('the list', () => {
  test('is read from either source, without films in Russian and broken rows', () => {
    const films = readFilms([
      {
        posicao: 1,
        imdbId: 'tt0245429',
        titulo: 'Spirited Away',
        tituloOriginal: 'Sen to Chihiro no kamikakushi',
        ano: 2001,
        notaImdb: 8.6,
        idiomaOriginal: 'ja',
      },
      { rank: 2, id: 'tt0110357', title: 'The Lion King', year: 1994, rating: 8.5 },
      { rank: 3, id: 'tt0091251', title: 'Come and See', year: 1985, rating: 8.3 },
      { imdbId: 'tt0000999', titulo: 'X', ano: 1999, notaImdb: 8, idiomaOriginal: 'ru' },
      { id: 'nonsense', title: 'X', year: 1999, rating: 8 },
      { id: 'tt0110357', title: 'Again', year: 1994, rating: 8.5 },
      null,
    ]);
    expect(films.map((film) => film.imdb)).toEqual(['tt0245429', 'tt0110357']);
    expect(films[0].original).toBe('Sen to Chihiro no kamikakushi');
    expect(readFilms({ message: 'Not found' })).toEqual([]);
  });
});

describe('the film on the site', () => {
  test('has the same title and year, not only one of them', () => {
    const remake = item('1', 'The Lion King', '2019');
    const right = item('2', 'The Lion King', '1994');
    expect(matchFilm(lion, [remake, item('3', 'Lion', '1994'), right])).toBe(right);
    expect(matchFilm(lion, [remake])).toBeUndefined();
    expect(matchFilm(lion, [])).toBeUndefined();
  });

  test('may differ in a year, accents and punctuation, and have several titles', () => {
    const leon = {
      imdb: 'tt0110413',
      title: 'Léon: The Professional',
      original: 'Léon',
      year: 1994,
      rating: 8.5,
    };
    expect(matchFilm(leon, [item('1', 'Leon', '1995')])?.id).toBe('1');
    expect(matchFilm(leon, [item('1', 'Leon The Professional / Léon', '1994')])?.id).toBe('1');
    const wallE = { imdb: 'tt0910970', title: 'WALL·E', year: 2008, rating: 8.4 };
    expect(matchFilm(wallE, [item('1', 'WALL-E', '2008')])?.id).toBe('1');
  });

  test('is a film and not a series of that name', () => {
    expect(
      matchFilm(lion, [item('1', 'The Lion King', '1994', { type: 'series' })]),
    ).toBeUndefined();
  });
});
