import { useRouter } from '../../app/router';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { CardList } from '../browse/CardList';
import { openDialog } from '../dialogs/dialogs';
import { selectList, useBookmarks } from './bookmarks';

export function BookmarksScreen() {
  const t = useT();
  const { lists, listsError } = useBookmarks();
  const selected = useRouter((state) => state.route.list ?? '');
  const options = lists.map(({ id, name, count }) => ({
    value: id,
    label: count === undefined ? name : `${name} (${count})`,
  }));
  return (
    <>
      <div className="bookmarks-toolbar bookmarks-lists" data-focus="row">
        <TvSelect
          label={t('Account list')}
          value={selected}
          options={[{ value: '', label: t('All bookmarks') }, ...options]}
          onChange={(value) => void selectList(value)}
        />
        <button type="button" data-nav-id="list-new" onClick={() => void openDialog('list-new')}>
          {t('New list')}
        </button>
        {lists.some((list) => list.id === selected) && (
          <>
            <button
              type="button"
              data-nav-id="list-rename"
              onClick={() => void openDialog('list-rename')}
            >
              {t('Rename')}
            </button>
            <button
              type="button"
              data-nav-id="list-delete"
              onClick={() => void openDialog('list-delete')}
            >
              {t('Delete list')}
            </button>
          </>
        )}
        {listsError && (
          <p className="error-text" role="alert">
            {listsError}
          </p>
        )}
      </div>
      <CardList />
    </>
  );
}
