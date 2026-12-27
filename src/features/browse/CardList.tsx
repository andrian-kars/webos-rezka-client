import { useMemo } from 'react';
import { useScreen } from '../../app/request';
import { useRouter } from '../../app/router';
import { ErrorBox } from '../../components/ErrorBox';
import { PosterCard } from '../../components/PosterCard';
import { SkeletonView } from '../../components/SkeletonView';
import { useT } from '../../i18n/i18n';
import { usePreferences } from '../preferences/preferences';
import { filterCards } from '../search/facets';
import { useSearch } from '../search/searchStore';
import { loadMore, lookFurther, MAX_CARDS, retryCards, useCards } from './cards';

/** What stands under the list: more of it, a way to get more, or its end. */
function ListEnd({ isFiltered }: { isFiltered: boolean }) {
  const t = useT();
  const { isLoading, error } = useScreen();
  const { cards, hasMore, isStoppedEarly } = useCards();
  if (error || (isLoading && !hasMore)) return null;
  if (isFiltered && hasMore) {
    return (
      <button
        className="quiet search-more"
        data-nav-id="search-more"
        type="button"
        onClick={loadMore}
      >
        {t('Look through more results')}
      </button>
    );
  }
  if (isLoading || hasMore) return null;
  if (isStoppedEarly) {
    return (
      <div className="list-more">
        <p className="muted">{t('The last pages had only titles that are hidden here.')}</p>
        <button
          className="quiet search-more"
          data-nav-id="list-further"
          type="button"
          onClick={lookFurther}
        >
          {t('Look further')}
        </button>
      </div>
    );
  }
  // The site has no more pages; without a word the list would seem to just stop.
  if (!cards.length || cards.length >= MAX_CARDS) return null;
  return (
    <p className="list-end" role="status">
      {t('End of the list')}
    </p>
  );
}

/** A list of titles that goes on as the viewer moves down. */
export function CardList() {
  const t = useT();
  const context = useRouter((state) => state.route.name);
  const { isLoading, error } = useScreen();
  const cards = useCards((state) => state.cards);
  const perRow = usePreferences((state) => state.cards);
  const { filters, searched } = useSearch();
  const isSearch = context === 'search';
  const shown = useMemo(
    () => (isSearch ? filterCards(cards, filters) : cards),
    [isSearch, cards, filters],
  );
  const isEmpty = !shown.length && !isLoading && !error && (!isSearch || searched !== '');
  const isFiltered = shown !== cards;

  return (
    <>
      {cards.length >= MAX_CARDS && (
        <p className="muted">{t('Showing the first {n} items.', { n: MAX_CARDS })}</p>
      )}
      {isLoading && !cards.length && <SkeletonView kind="grid" count={perRow * 2} />}
      {error && !cards.length && <ErrorBox text={error} onRetry={retryCards} />}
      {isEmpty && (
        <p className="empty-message" role="status">
          {t('Nothing found')}
        </p>
      )}
      <div className="poster-grid" data-focus="grid" aria-busy={isLoading}>
        {shown.map((item) => (
          <PosterCard key={item.id} item={item} context={context} />
        ))}
      </div>
      {isLoading && cards.length > 0 && <SkeletonView kind="grid" count={perRow} />}
      {error && cards.length > 0 && (
        <div className="pagination-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={retryCards}>
            {t('Retry')}
          </button>
        </div>
      )}
      <ListEnd isFiltered={isFiltered} />
      {isLoading && (
        <span className="sr-only" role="status">
          {t(cards.length ? 'Loading more…' : 'Loading results…')}
        </span>
      )}
    </>
  );
}
