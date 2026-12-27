import { useRouter } from '../../app/router';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { CardList } from './CardList';
import { changeList } from './cards';
import { genreOptions, type Sort, sortOptions, yearOptions } from './categories';

export function CatalogScreen() {
  const t = useT();
  const route = useRouter((state) => state.route);
  const { category, genre = '', sort = 'new', year = 0 } = route;

  const changeSort = (value: Sort) => {
    // Only the best titles can be chosen by year, and the IMDb list has no genres.
    void changeList({
      ...route,
      sort: value,
      year: value === 'best' ? route.year : undefined,
      genre: value === 'imdb' ? undefined : route.genre,
    });
  };

  return (
    <>
      <div className="bookmarks-toolbar catalog-toolbar" data-focus="row">
        {category && sort !== 'imdb' && (
          <TvSelect
            label={t('Genre')}
            value={genre}
            options={genreOptions(category)}
            onChange={(value) => void changeList({ ...route, genre: value })}
          />
        )}
        <TvSelect
          label={t('Sort by')}
          value={sort}
          options={sortOptions(route)}
          onChange={changeSort}
        />
        {sort === 'best' && (
          <TvSelect
            label={t('Year')}
            value={year}
            options={yearOptions()}
            onChange={(value) => void changeList({ ...route, year: value || undefined })}
          />
        )}
      </div>
      <CardList />
    </>
  );
}
