import type { CatalogSort } from '../../api/types';
import { useRouter } from '../../app/router';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { CardList } from './CardList';
import { changeList } from './cards';
import { genreOptions, sortOptions, yearOptions } from './categories';

export function CatalogScreen() {
  const t = useT();
  const route = useRouter((state) => state.route);
  const { category, genre = '', sort = 'new', year = 0 } = route;

  const changeSort = (value: CatalogSort) => {
    // Only the best titles can be chosen by year.
    void changeList({ ...route, sort: value, year: value === 'best' ? route.year : undefined });
  };

  return (
    <>
      <div className="bookmarks-toolbar catalog-toolbar" data-focus="row">
        {category && (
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
          options={sortOptions(!!category)}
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
