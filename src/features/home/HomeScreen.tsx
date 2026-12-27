import { AppIcon } from '../../components/AppIcon';
import { PosterCard } from '../../components/PosterCard';
import { SkeletonView } from '../../components/SkeletonView';
import { navigate } from '../../app/router';
import { useT } from '../../i18n/i18n';
import { openBookmarks } from '../bookmarks/bookmarks';
import { useSession } from '../session/sessionStore';
import { loadShelf, type ShelfId, useShelves, visibleShelves } from './shelves';

const TITLES: Record<ShelfId, string> = {
  continue: 'Continue watching',
  bookmarks: 'My bookmarks',
  new: 'New',
  popular: 'Popular',
  watching: 'Watching now',
  soon: 'Coming soon',
};

function seeAll(id: ShelfId) {
  if (id === 'bookmarks') void openBookmarks();
  else if (id === 'continue') void navigate({ name: 'continue', title: TITLES.continue });
  else void navigate({ name: 'catalog', title: 'Films and series', sort: id });
}

function EmptyShelf({ id }: { id: ShelfId }) {
  const t = useT();
  const [icon, title, text] =
    id === 'continue'
      ? [
          '▷',
          t('Your history starts with the first film'),
          t('Items from your account will appear here.'),
        ]
      : id === 'bookmarks'
        ? [
            '＋',
            t('Your future favourites'),
            t('Add films and series to your lists from their pages.'),
          ]
        : ['＋', t('Nothing here yet'), t('Try refreshing this section a little later.')];
  return (
    <div className="empty-state compact">
      <span aria-hidden="true">{icon}</span>
      <div>
        <h3>{title}</h3>
        <p>{text}</p>
      </div>
    </div>
  );
}

function ShelfError({ id, error }: { id: ShelfId; error: string }) {
  const t = useT();
  return (
    <div className="empty-state compact" role="alert">
      <p>{error}</p>
      <button type="button" onClick={() => void loadShelf(id)}>
        {t('Retry')}
      </button>
    </div>
  );
}

function Shelf({ id }: { id: ShelfId }) {
  const t = useT();
  const { items, isLoading, error } = useShelves((state) => state[id]);
  const title = t(TITLES[id]);
  return (
    <section className="shelf" data-focus="area" data-focus-lock>
      <div className="section-heading">
        <h2>{title}</h2>
      </div>
      {isLoading && !items.length && <SkeletonView kind="shelves" />}
      {error ? (
        <ShelfError id={id} error={error} />
      ) : (
        !isLoading && !items.length && <EmptyShelf id={id} />
      )}
      {items.length > 0 && (
        <div className="poster-row" data-focus="row">
          {items.map((item) => (
            <PosterCard key={item.id} item={item} context={id} />
          ))}
          <button
            type="button"
            className="see-all"
            data-nav-id={`all-${id}`}
            aria-label={t('See all: {name}', { name: title })}
            onClick={() => {
              seeAll(id);
            }}
          >
            <span className="see-all-tile">
              <span className="see-all-label">
                <AppIcon name="collections" />
                {t('See all')}
              </span>
            </span>
          </button>
        </div>
      )}
    </section>
  );
}

export function HomeScreen() {
  const t = useT();
  const hasAccount = useSession((state) => !!state.status?.account);
  return (
    <>
      <h1 className="sr-only">{t('What shall we watch today?')}</h1>
      {visibleShelves(hasAccount).map((id) => (
        <Shelf key={id} id={id} />
      ))}
    </>
  );
}
