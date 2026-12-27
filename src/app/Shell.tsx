import { type FocusEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { AmbientBackdrop } from '../components/AmbientBackdrop';
import { BookmarksScreen } from '../features/bookmarks/BookmarksScreen';
import { CardList } from '../features/browse/CardList';
import { loadMoreIfNeeded } from '../features/browse/cards';
import { CatalogScreen } from '../features/browse/CatalogScreen';
import { DetailsScreen } from '../features/details/DetailsScreen';
import { useDetails } from '../features/details/detailsStore';
import {
  closeWatchedNote,
  retryWatched,
  useWatched,
  watchedError,
} from '../features/details/watched';
import { HomeScreen } from '../features/home/HomeScreen';
import { usePerson } from '../features/person/person';
import { PersonScreen } from '../features/person/PersonScreen';
import { usePreferences } from '../features/preferences/preferences';
import { SearchScreen } from '../features/search/SearchScreen';
import { ProfileScreen } from '../features/session/ProfileScreen';
import { useSession } from '../features/session/sessionStore';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { useSite } from '../features/translation/siteText';
import { UpdatesScreen } from '../features/updates/UpdatesScreen';
import { serviceText, useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { setScroller, useRouter } from './router';
import { type Route, routeKey, type RouteName } from './routes';
import { Sidebar } from './Sidebar';

const screens: Record<RouteName, () => ReactNode> = {
  home: HomeScreen,
  search: SearchScreen,
  catalog: CatalogScreen,
  collections: CardList,
  bookmarks: BookmarksScreen,
  continue: CardList,
  updates: UpdatesScreen,
  details: DetailsScreen,
  person: PersonScreen,
  settings: SettingsScreen,
  profile: ProfileScreen,
};
/** These have a heading of their own. */
const UNTITLED: RouteName[] = ['home', 'details', 'person'];
const WITHOUT_BACKDROP: RouteName[] = ['updates', 'settings', 'profile'];

function ScreenTitle({ route }: { route: Route }) {
  const t = useT();
  const site = useSite();
  if (UNTITLED.includes(route.name)) return null;
  return (
    <header className="page-header">
      <h1>{route.collection ? site.text(route.title) : t(route.title)}</h1>
    </header>
  );
}

function Warnings() {
  useT();
  const warnings = useSession((state) => state.status?.warnings) ?? [];
  // Those about saved positions have a place of their own in the menu.
  const shown = warnings.filter((text) => !/position|sync/i.test(text)).map(serviceText);
  if (!shown.length) return null;
  return (
    <div className="warning-strip" role="status">
      {shown.join(' · ')}
    </div>
  );
}

function WatchedNotice() {
  const t = useT();
  const error = useWatched(watchedError);
  const { pending, note } = useWatched();
  const isBusy = pending.length > 0;
  if (!isBusy && !note && !error) return null;
  return (
    <div className={classes('sync-notice', error && 'failed')} data-focus="row" role="status">
      <span>{error || (isBusy ? t('Updating watched marks…') : note)}</span>
      {error && (
        <button type="button" onClick={retryWatched}>
          {t('Retry marks')}
        </button>
      )}
      {!error && !isBusy && (
        <button
          type="button"
          aria-label={t('Close the watched episodes notification')}
          onClick={closeWatchedNote}
        >
          ×
        </button>
      )}
    </div>
  );
}

/**
 * The poster in focus, for the glow behind the page. After a short pause, so that running along a
 * row does not flicker it.
 */
function useFocusedPoster(place: string) {
  const [focused, setFocused] = useState({ place, src: '' });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [place],
  );
  const onFocus = ({ target }: FocusEvent) => {
    const card = target.closest('.poster-card');
    if (!card) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setFocused({ place, src: card.querySelector('img')?.getAttribute('src') ?? '' });
    }, 280);
  };
  return { poster: focused.place === place ? focused.src : '', onFocus };
}

function Backdrop({ name, poster }: { name: RouteName; poster: string }) {
  const site = useSite();
  const isOn = usePreferences((state) => state.backdrop);
  const details = useDetails((state) => state.details);
  const photo = usePerson((state) => state.person?.photo);
  let src = poster;
  if (name === 'details') src = (details && site.poster(details)) ?? '';
  else if (name === 'person') src = photo ?? poster;
  else if (WITHOUT_BACKDROP.includes(name)) src = '';
  return <AmbientBackdrop src={isOn ? src : ''} isStrong={name === 'details'} />;
}

/** The menu and the open screen. `isCovered` while a window over them has the remote. */
export function Shell({ isCovered }: { isCovered: boolean }) {
  const route = useRouter((state) => state.route);
  const cards = usePreferences((state) => state.cards);
  const { poster, onFocus } = useFocusedPoster(routeKey(route));
  const Screen = screens[route.name];
  return (
    <div className="app-shell" style={{ '--cards': cards }} inert={isCovered}>
      <Backdrop name={route.name} poster={poster} />
      <Sidebar />
      <main
        ref={setScroller}
        className={classes('content-area', route.name === 'collections' && 'collections-screen')}
        data-focus="area"
        data-focus-edge
        onFocus={onFocus}
        onScroll={loadMoreIfNeeded}
      >
        <ScreenTitle route={route} />
        <Warnings />
        <WatchedNotice />
        <Screen />
      </main>
    </div>
  );
}
