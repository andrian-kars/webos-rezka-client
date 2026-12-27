import { useScreen } from '../../app/request';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { CardList } from '../browse/CardList';
import { useCards } from '../browse/cards';
import { useSite } from '../translation/siteText';
import { categoryLabel, categoryOf, facetOptions } from './facets';
import {
  clearHistory,
  filterResults,
  openSuggestion,
  repeatSearch,
  submitSearch,
  typeQuery,
} from './search';
import { useSearch } from './searchStore';

function SearchForm() {
  const t = useT();
  const query = useSearch((state) => state.query);
  return (
    <form
      className="search-form"
      data-focus="row"
      onSubmit={(event) => {
        event.preventDefault();
        submitSearch();
      }}
    >
      <label className="sr-only" htmlFor="search-query">
        {t('Film or series title')}
      </label>
      <input
        id="search-query"
        name="query"
        type="search"
        autoComplete="off"
        placeholder={t('Film or series title…')}
        data-nav-id="search-input"
        data-autofocus
        value={query}
        onChange={(event) => {
          typeQuery(event.target.value);
        }}
      />
      {/* Coming back up lands here, as the focus in the field opens the TV's keyboard. */}
      <button className="primary" data-nav-id="search-submit" data-focus-default type="submit">
        {t('Find')}
      </button>
    </form>
  );
}

function Suggestions() {
  const t = useT();
  const site = useSite();
  const suggestions = useSearch((state) => state.suggestions);
  if (!suggestions.length) return null;
  return (
    <section
      className="search-suggestions"
      data-focus="list"
      role="region"
      aria-label={t('Suggestions')}
    >
      {suggestions.map((item) => {
        const title = site.title(item);
        const category = categoryOf(item);
        const original = item.originalTitle === title ? '' : item.originalTitle;
        const meta = [category && categoryLabel(category), original, site.meta(item.meta)];
        return (
          <button
            key={item.id}
            className="search-suggestion"
            data-nav-id={`suggest-${item.id}`}
            type="button"
            onClick={() => {
              openSuggestion(item);
            }}
          >
            <span className="search-suggestion-title">{title}</span>
            <span className="search-suggestion-meta">{meta.filter(Boolean).join(' · ')}</span>
            {item.rating && <span className="search-suggestion-rating">{item.rating}</span>}
          </button>
        );
      })}
    </section>
  );
}

function RecentSearches() {
  const t = useT();
  const { history, suggestions } = useSearch();
  if (!history.length || suggestions.length) return null;
  return (
    <section className="search-history" role="region" aria-label={t('Recent searches')}>
      <div className="search-history-heading">{t('Recent searches')}</div>
      <div className="search-history-items" data-focus="row">
        {history.map((item, index) => (
          <button
            key={item}
            className="search-history-query"
            data-focus-default={index === 0 || undefined}
            type="button"
            onClick={() => {
              repeatSearch(item);
            }}
          >
            {item}
          </button>
        ))}
        <button
          className="quiet"
          data-nav-id="search-clear"
          type="button"
          onClick={() => void clearHistory()}
        >
          {t('Clear')}
        </button>
      </div>
    </section>
  );
}

function Filters() {
  useT();
  const cards = useCards((state) => state.cards);
  const filters = useSearch((state) => state.filters);
  const isLoading = useScreen((state) => state.isLoading);
  const facets = facetOptions(cards, filters);
  if (!facets.length) return null;
  return (
    <div
      className="bookmarks-toolbar catalog-toolbar search-filters"
      data-focus="row"
      aria-busy={isLoading}
    >
      {facets.map(({ name, label, options }) => (
        <TvSelect
          key={name}
          label={label}
          value={filters[name]}
          options={options}
          onChange={(value) => {
            filterResults(name, value);
          }}
        />
      ))}
    </div>
  );
}

export function SearchScreen() {
  return (
    <>
      <SearchForm />
      <Suggestions />
      <RecentSearches />
      <Filters />
      <CardList />
    </>
  );
}
