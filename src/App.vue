<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { api, ApiError } from './api';
import { createProgressQueue, nearEnd, nextEpisode, selectTranslator } from './player.mjs';
import { forgetPlaying, savePlaying, takePlaying } from './playing';
import { focusFirst, installNavigation, platformBack } from './navigation';
import PosterCard from './components/PosterCard.vue';
import SkeletonView from './components/SkeletonView.vue';
import iconUrl from '../webos/large-icon.png';
import VideoPlayer from './components/VideoPlayer.vue';
import CommentsSection from './components/CommentsSection.vue';
import SettingsScreen from './components/SettingsScreen.vue';
import ClockText from './components/ClockText.vue';
import AmbientBackdrop from './components/AmbientBackdrop.vue';
import { readPreferences, savePreferences } from './preferences';
import { savedMirror } from './service-store';
import { checkDaily, newVersion } from './updates';
import mirrorList from './mirrors.json';
import TvSelect from './components/TvSelect.vue';
import AppIcon from './components/AppIcon.vue';
import genreData from './genres.json';
import { language, languages, serviceText, setLanguage, t } from './i18n';
import { posterFailed, siteMeta, sitePoster, siteText, siteTitle, translating } from './translate';
import type { Playing } from './playing';
import type { BookmarkList, CatalogSort, Content, ContinueItem, Details, Episode, EpisodeUpdate, Methods, Page, PersonDetails, PersonSummary, PlaybackSource, Preferences, SaveProgress, Status } from './types';

type Route = { name: 'home' | 'search' | 'catalog' | 'collections' | 'updates' | 'details' | 'person' | 'bookmarks' | 'continue' | 'settings' | 'profile'; title: string; category?: string; collection?: string; genre?: string; sort?: CatalogSort; year?: number; url?: string };
type Shelf = { id: 'continue' | 'bookmarks' | 'new' | 'popular' | 'watching' | 'soon'; title: string; subtitle: string; items: (Content | ContinueItem)[]; loading: boolean; error: string };
type RouteSnapshot = { focus: string; scroll: number; rows: number[]; detail?: { summary?: Content; season: number; episode?: number; scheduleSeason?: number; scheduleExpanded: boolean; partsExpanded: boolean } };
// A long list keeps every card, so it has to end somewhere.
const maxCards = 1000;
const route = ref<Route>({ name: 'home', title: 'Home' });
const history: Route[] = [];
const routeKey = (value: Route, listId = selectedList.value) => `${value.name}:${value.name === 'bookmarks' ? listId : value.name === 'catalog' ? [value.collection || value.category, value.genre || '', value.sort || 'new', value.year || ''].join('/') : value.url || ''}`;
const snapshots = new Map<string, RouteSnapshot>();
const cache = new Map<string, Page>();
const shelfRequests = new Map<Shelf['id'], number>();
// Going back to Home does not ask the site for its rows each time. The catalog's change slowly, the bookmarks only
// here or on another device, and Continue watching after a video, which makes it out of date at once.
const shelfTimes = new Map<Shelf['id'], number>();
const minutes = 60000;
const isAccountShelf = (id: Shelf['id']) => id === 'continue' || id === 'bookmarks';
const shelfFresh = (shelf: Shelf) => {
  const age = Date.now() - (shelfTimes.get(shelf.id) ?? -Infinity);
  return (shelf.items.length > 0 || isAccountShelf(shelf.id)) && age >= 0 && age < (shelf.id === 'continue' ? 10 : shelf.id === 'bookmarks' ? 30 : 180) * minutes;
};
// These rows also outlast the app. "New" needs no request of its own: it comes with the page that confirms the account.
const keptShelves = ['popular', 'watching', 'soon'];
function keepShelves() {
  const kept = shelves.filter(shelf => keptShelves.includes(shelf.id) && shelfFresh(shelf)).map(shelf => ({ id: shelf.id, at: shelfTimes.get(shelf.id), items: shelf.items }));
  try { localStorage.setItem('rezka.shelves', JSON.stringify({ mirror: status.value?.mirror, shelves: kept })); } catch { /* They are loaded at the next start. */ }
}
function takeShelves(from: string) {
  shelfTimes.clear();
  try {
    const saved = JSON.parse(localStorage.getItem('rezka.shelves') || 'null');
    if (saved?.mirror !== from) return;
    for (const { id, at, items } of saved.shelves) {
      const shelf = shelves.find(item => item.id === id);
      if (!shelf || !keptShelves.includes(id) || !Number.isFinite(at) || !Array.isArray(items) || !items.every(item => typeof item?.id === 'string' && typeof item.url === 'string' && typeof item.title === 'string')) continue;
      shelf.items = items; shelfTimes.set(id, at);
      if (!shelfFresh(shelf)) shelf.items = [];
    }
  } catch { /* They are loaded again. */ }
}
const scroller = ref<HTMLElement>();
const status = ref<Status | null>(null);
const visibleWarnings = computed(() => status.value?.warnings?.filter(warning => !/position|sync/i.test(warning)).map(serviceText) || []);
const accountName = computed(() => status.value?.account?.name === 'HDRezka user' ? t('Profile') : status.value?.account?.name || t('Profile'));
const categories = [{ id: 'films', label: 'Films', icon: 'film' }, { id: 'series', label: 'Series', icon: 'series' }, { id: 'cartoons', label: 'Cartoons', icon: 'cartoons' }, { id: 'animation', label: 'Anime', icon: 'anime' }] as const;
const categoryNames: Record<string, string> = { ...Object.fromEntries(categories.map(item => [item.id, item.label])), show: 'TV shows' };
const catalogGenres = computed(() => {
  const slugs = genreData.categories[route.value.category as keyof typeof genreData.categories] || [];
  const genres = slugs.map(value => ({ value, label: t(genreData.names[value as keyof typeof genreData.names]) })).sort((a, b) => a.label.localeCompare(b.label, language.value));
  return [{ value: '', label: t('All genres') }, ...genres];
});
const catalogSorts = computed(() => [{ value: 'new', label: t('Recently added') }, { value: 'popular', label: t('Popular') }, { value: 'watching', label: t('Watching now') }, { value: 'soon', label: t('Coming soon') }, ...(!route.value.category ? [] : [{ value: 'best', label: t('Best') }])]);
const catalogYears = computed(() => {
  const current = new Date().getFullYear();
  return [{ value: 0, label: t('All years') }, ...Array.from({ length: current - 1929 }, (_, index) => ({ value: current - index, label: String(current - index) }))];
});
const otherLanguage = computed(() => languages.find(item => item.value !== language.value)!);
let accountVersion = 0;
let authRecoveryVersion = -1;
let changingAccount = false;
const initializing = ref(true);
const bootstrapError = ref('');
const loginBusy = ref(false);
const accountError = ref('');
const accountLoading = ref(false);
const username = ref('');
const password = ref('');
const mirror = ref('');
const mirrors = computed(() => mirrorList.map(item => ({ value: `https://${item.host}`, label: item.signIn ? t('{mirror} (sign-in needed)', { mirror: item.host }) : item.host })));
const settingsNote = ref('');
const shelves = reactive<Shelf[]>([
  { id: 'continue', title: 'Continue watching', subtitle: 'Pick up where you left off', items: [], loading: false, error: '' },
  { id: 'bookmarks', title: 'My bookmarks', subtitle: 'Saved in your account', items: [], loading: false, error: '' },
  { id: 'new', title: 'New', subtitle: 'Recently added to the catalog', items: [], loading: false, error: '' },
  { id: 'popular', title: 'Popular', subtitle: 'The most popular titles', items: [], loading: false, error: '' },
  { id: 'watching', title: 'Watching now', subtitle: 'What people are watching now', items: [], loading: false, error: '' },
  { id: 'soon', title: 'Coming soon', subtitle: 'Titles to look forward to', items: [], loading: false, error: '' }
]);
const visibleShelves = computed(() => status.value?.account ? shelves : shelves.filter(shelf => shelf.id !== 'continue' && shelf.id !== 'bookmarks'));
const cards = ref<Content[]>([]);
const page = ref(1);
const hasMore = ref(false);
// Whole pages can be empty, as Russian titles are left out. After a few such pages in a row the app stops and offers to look further.
let emptyPages = 0;
const stoppedEarly = ref(false);
const loading = ref(false);
const loadMoreFailed = ref(false);
const screenError = ref('');
const query = ref('');
const searchedQuery = ref('');
const searchHistory = ref<string[]>([]);
const suggestions = ref<Content[]>([]);
// Search results are filtered here, by what their links and descriptions say: the site's search has no filters.
const facets = {
  category: { label: 'Type', all: 'All types', of: (item: Content) => { const id = new URL(item.url).pathname.split('/')[1]!; return categoryNames[id] ? id : ''; }, name: (value: string) => t(categoryNames[value]!) },
  genre: { label: 'Genre', all: 'All genres', of: (item: Content) => { const parts = new URL(item.url).pathname.split('/'); return parts.length > 3 && parts[2]! in genreData.names ? parts[2]! : ''; }, name: (value: string) => t(genreData.names[value as keyof typeof genreData.names]) },
  year: { label: 'Year', all: 'All years', of: (item: Content) => item.meta?.match(/(?:19|20)\d{2}/)?.[0] || '', name: (value: string) => value },
};
type Facet = keyof typeof facets;
const facetNames = Object.keys(facets) as Facet[];
const searchFilters = reactive<Record<Facet, string>>({ category: '', genre: '', year: '' });
const filtering = computed(() => route.value.name === 'search' && facetNames.some(name => searchFilters[name]));
const matchesFilters = (item: Content, except?: Facet) => facetNames.every(name => name === except || !searchFilters[name] || facets[name].of(item) === searchFilters[name]);
const shownCards = computed(() => filtering.value ? cards.value.filter(item => matchesFilters(item)) : cards.value);
const searchFacets = computed(() => route.value.name !== 'search' ? [] : facetNames.map(name => {
  const values = new Set(cards.value.filter(item => matchesFilters(item, name)).map(facets[name].of).filter(Boolean));
  if (searchFilters[name]) values.add(searchFilters[name]);
  const options = [...values].map(value => ({ value, label: facets[name].name(value) })).sort((a, b) => name === 'year' ? Number(b.value) - Number(a.value) : a.label.localeCompare(b.label, language.value));
  return { name, label: t(facets[name].label), options: [{ value: '', label: t(facets[name].all) }, ...options] };
}).filter(facet => new Set(cards.value.map(facets[facet.name].of).filter(Boolean)).size > 1));
const lists = ref<BookmarkList[]>([]);
const selectedList = ref('');
const listsError = ref('');
const currentList = computed(() => lists.value.find(list => list.id === selectedList.value));
const listName = ref('');
const updates = ref<EpisodeUpdate[]>();
let updatesAt = 0, listsAt = 0, statusAt = 0;
const updatesPartial = ref(false);
const updatesScope = ref<'mine' | 'all'>('mine');
const shownUpdates = computed(() => (updates.value || []).filter(item => !status.value?.account || updatesScope.value === 'all' || item.mine));
const updateDays = computed(() => {
  const today = new Date(), yesterday = new Date(today); yesterday.setDate(today.getDate() - 1);
  const local = (value: Date) => [value.getFullYear(), value.getMonth() + 1, value.getDate()].map(part => String(part).padStart(2, '0')).join('-');
  return [...new Set(shownUpdates.value.map(item => item.date))].map(date => {
    const full = new Intl.DateTimeFormat(language.value, { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
    return { date, label: date === local(today) ? t('Today') : date === local(yesterday) ? t('Yesterday') : full.charAt(0).toUpperCase() + full.slice(1), items: shownUpdates.value.filter(item => item.date === date) };
  });
});
const details = ref<Details>();
const person = ref<PersonDetails>();
const personName = computed(() => { const { name = '', originalName } = person.value || {}; return translating.value && language.value === 'en' && originalName ? originalName : siteText(name); });
const detailSummary = ref<Content>();
const detailBookmarked = ref<boolean>();
const confirmedBookmarks = reactive(new Set<string>());
const bookmarksComplete = ref(false);
const detailRatings = computed(() => details.value?.ratings?.filter(item => item.score.trim()) || []);
const detailGenres = computed(() => details.value?.genres?.map(value => value.trim()).filter(Boolean) || []);
const detailPeople = computed(() => {
  const people = new Map<string, PersonSummary & { roles: string[] }>();
  const add = (items: PersonSummary[] | undefined, role: string) => items?.forEach(item => {
    const key = item.id;
    const existing = people.get(key);
    if (existing) { if (!existing.roles.includes(role)) existing.roles.push(role); }
    else people.set(key, { ...item, name: siteText(item.name), roles: [role] });
  });
  add(details.value?.actors, t('Actor')); add(details.value?.directors, t('Director'));
  return [...people.values()].map(item => ({ ...item, role: item.roles.join(' · ') }));
});
const detailFacts = computed(() => {
  const value = details.value;
  if (!value) return [];
  const summary = detailSummary.value?.url === value.url ? detailSummary.value : undefined;
  const publicFields = [value.status, value.meta, summary?.status, summary?.meta];
  const publicMeta = publicFields.filter(Boolean).join(' ');
  const years = publicMeta.match(/((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|\.{3}|…)/);
  const runYears = years ? `${years[1]}–${years[2] === '...' ? '…' : years[2]}` : '';
  const completed = publicFields.some(text => /(?:^|[(,;·])\s*(?:(?:сериал|проект)\s+)?заверш[её]н(?:\s*\(все серии\))?\s*(?:$|[),;·])/i.test(text || ''));
  const state = completed ? t('Ended')
    : years && /^(?:\.{3}|…)$/.test(years[2]!) || value.status === 'Выходит' || summary?.status === 'Выходит' ? t('Ongoing') : '';
  return [
    [value.releaseDate?.trim() ? t('Premiere') : t('Year'), siteText(value.releaseDate) || value.year],
    [t('Years aired'), value.type === 'series' ? runYears : ''],
    [t('Status'), value.type === 'series' ? state : ''],
    [t('Countries'), value.countries?.map(siteText).filter(Boolean).join(', ')],
    [t('Duration'), siteText(value.duration)],
    [t('Age rating'), siteText(value.ageRating)]
  ].map(([label, value]) => ({ label, value })).filter(fact => fact.value);
});
const translator = ref('');
const selectedSeason = ref(1);
const selectedEpisode = ref<number | undefined>();
const selectedScheduleSeason = ref<number>();
const scheduleExpanded = ref(false);
const partsExpanded = ref(false);
let requestedContinue: ContinueItem['progress'] | undefined;
const seasons = computed(() => [...new Set(details.value?.episodes.map(item => item.season) || [])]);
const episodes = computed(() => details.value?.episodes.filter(item => item.season === selectedSeason.value) || []);
const chosenEpisode = computed(() => episodes.value.find(item => item.episode === selectedEpisode.value));
const scheduleSeasons = computed(() => [...new Set(details.value?.schedule?.map(item => item.season) || [])]);
const scheduleEpisodes = computed(() => details.value?.schedule?.filter(item => item.season === selectedScheduleSeason.value) || []);
const orderedScheduleEpisodes = computed(() => {
  const upcoming = scheduleEpisodes.value.filter(item => item.state === 'upcoming').sort((a, b) => a.episode - b.episode);
  const aired = scheduleEpisodes.value.filter(item => item.state === 'aired').sort((a, b) => b.episode - a.episode);
  return upcoming.length ? [...upcoming, ...aired] : aired;
});
const visibleScheduleEpisodes = computed(() => scheduleExpanded.value ? orderedScheduleEpisodes.value : orderedScheduleEpisodes.value.slice(0, 3));
const visibleFranchiseParts = computed(() => {
  const parts = details.value?.parts || [];
  return partsExpanded.value ? parts : parts.slice(0, 3);
});
const preparedSource = ref<PlaybackSource>();
const playbackSource = ref<PlaybackSource>();
const sourceError = ref('');
const playStarting = ref(false);
const descriptionExpanded = ref(false);
let sourceController = new AbortController();
let sourceKey = '';
let sourceRequest: Promise<PlaybackSource | undefined> | undefined;
const selectionKey = computed(() => details.value && translator.value && (details.value.type === 'movie' || chosenEpisode.value)
  ? JSON.stringify([details.value.id, translator.value, chosenEpisode.value?.season, chosenEpisode.value?.episode]) : '');
type WatchedChange = Methods['setEpisodeWatched']['params'];
const watchedPending = reactive(new Set<string>());
const watchedDesired = new Map<string, WatchedChange>();
const watchedFailures = reactive(new Map<string, { change: WatchedChange; error: string }>());
const watchedNote = ref('');
const watchedError = computed(() => [...watchedFailures.values()].map(item => item.error).join(' · '));
const watchedKey = (value: WatchedChange) => `${value.url}:${value.season}:${value.episode}`;
const modal = ref<'bookmark' | 'list-new' | 'list-rename' | 'list-delete' | 'logout' | 'unsent' | null>(null);
const modalBusy = ref(false);
const modalError = ref('');
let modalToken = 0;
let modalOrigin: HTMLElement | null = null;
const trailerOpen = ref(false);
const trailerLoading = ref(false);
const trailerUrl = ref('');
const trailerStarted = ref(false);
const trailerError = ref('');
let trailerToken = 0;
let trailerOrigin: HTMLElement | null = null;
let trailerController = new AbortController();
const playerOpen = ref(false);
// Set when the TV closed the app during a film: where to go on from.
const startAt = ref<number>();
let reopening = takePlaying();
watch(playerOpen, open => { shelfTimes.delete('continue'); if (!open) { startAt.value = undefined; forgetPlaying(); } });
const playerRef = ref<InstanceType<typeof VideoPlayer>>();
const preferences = reactive<Preferences>(readPreferences());
watch(() => preferences.translate, value => { translating.value = value; }, { immediate: true });
// Poster ratings were looked up one title at a time until 0.14.1. Their store is no longer needed.
try { localStorage.removeItem('rezka.ratings'); } catch { /* Nothing to clean. */ }
// The backdrop follows the poster in focus, after a short pause so that running along a row does not flicker it.
const focusedPoster = ref('');
// After a click with the pointer the menu folds away, even though the pointer still rests on it.
const sidebarResting = ref(false);
let posterTimer = 0;
function followFocus(event: FocusEvent) {
  const card = (event.target as HTMLElement | null)?.closest?.('.poster-card');
  if (!card) return;
  const src = card.querySelector('img')?.getAttribute('src') || '';
  clearTimeout(posterTimer);
  posterTimer = window.setTimeout(() => { focusedPoster.value = src; }, 280);
}
const ambientSrc = computed(() => {
  if (!preferences.backdrop) return '';
  if (route.value.name === 'details') return details.value && sitePoster(details.value) || '';
  if (route.value.name === 'person') return person.value?.photo || focusedPoster.value;
  return ['home', 'catalog', 'search', 'collections', 'bookmarks', 'continue'].includes(route.value.name) ? focusedPoster.value : '';
});
watch(() => routeKey(route.value), () => { clearTimeout(posterTimer); focusedPoster.value = ''; });
const sync = reactive({ status: 'idle', count: 0, error: '' });
const pendingPositions = ref<SaveProgress[]>([]);
const episodeSyncError = ref('');
let episodeRetry: SaveProgress | undefined;
const recovered = ref(false);
let persistenceKey = '';
let screenController = new AbortController();
let requestVersion = 0;
let inputVersion = 0;
const recordInput = () => { inputVersion++; };
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let automaticRetryUsed = false;
let removeNavigation: (() => void) | undefined;
const message = (value: unknown) => value instanceof Error ? value.message : t('Could not load the data. Please try again.');
function readSearchHistory() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(searchHistoryKey()) || '[]');
    return Array.isArray(saved) ? [...new Set(saved.filter((value): value is string => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 100).map(value => value.trim()))].slice(0, 6) : [];
  } catch { return []; }
}
function searchHistoryKey() { return `rezka.search-history.${encodeURIComponent(status.value?.mirror || mirror.value || 'default')}.${encodeURIComponent(status.value?.account?.id || 'guest')}`; }
function rememberSearch(value: string) {
  const term = value.trim();
  if (!term || term.length > 100) return;
  searchHistory.value = [term, ...searchHistory.value.filter(item => item.toLocaleLowerCase() !== term.toLocaleLowerCase())].slice(0, 6);
  try { localStorage.setItem(searchHistoryKey(), JSON.stringify(searchHistory.value)); } catch { /* Search still works when local history storage is unavailable. */ }
}
async function clearSearchHistory() {
  searchHistory.value = [];
  try { localStorage.removeItem(searchHistoryKey()); } catch { /* Keep the cleared in-memory state. */ }
  await nextTick(); document.querySelector<HTMLElement>('[data-nav-id="search-input"]')?.focus({ preventScroll: true });
}
// Key by key, because Object.assign into a reactive object never ends in Chrome 68 (webOS 5).
function updatePreferences(value: Preferences) { for (const [key, item] of Object.entries(value)) (preferences as Record<string, unknown>)[key] = item; try { savePreferences(preferences); } catch { settingsNote.value = t('Could not save the settings on this device.'); } }
let saves: ReturnType<typeof createProgressQueue> | undefined;
function createAccountQueue() {
  const queue = createProgressQueue(async value => {
    if (changingAccount || !status.value?.account) return Promise.reject(new ApiError('ACCOUNT_CHANGED', t("The account changed. The position was kept in the previous account's queue.")));
    const version = accountVersion;
    const result = await api.call('saveProgress', value);
    if (version !== accountVersion || value.localOnly) return;
    // A remote outage must never block the next durable local position.
    episodeSyncError.value = result.episodeSynced ? '' : serviceText(result.syncError?.message || 'HDRezka did not confirm the current episode.');
    episodeRetry = result.episodeSynced ? undefined : value;
  }, state => {
    sync.status = state.status; sync.count = state.count;
    if (state.error) sync.error = message(state.error);
    if (state.status === 'synced' || state.status === 'idle') sync.error = '';
    queueMicrotask(() => {
      if (saves !== queue) return;
      pendingPositions.value = queue.pending();
      if (!persistenceKey) return;
      try { const pending = queue.pending(); if (pending.length) localStorage.setItem(persistenceKey, JSON.stringify(pending)); else localStorage.removeItem(persistenceKey); } catch { sync.error = t('Could not save the queue on this device. Keep the app open and try sending again.'); }
    });
    if (state.status === 'failed' && state.error && !automaticRetryUsed && !recovered.value && (state.error as { retryable?: boolean }).retryable) {
      automaticRetryUsed = true;
      retryTimer = setTimeout(() => { void queue.retry(); }, 5000);
    }
  });
  return queue;
}
function saveProgress(value: SaveProgress) {
  // The row may stay as it was until Home is opened again, and other lists look here for where a title was left.
  const watched = (shelves.find(shelf => shelf.id === 'continue')!.items as ContinueItem[]).find(item => item.id === value.id);
  if (watched) watched.progress = { ...watched.progress, ...value };
  if (!changingAccount && status.value?.account && status.value.capabilities.progress) saves?.enqueue(value);
}
function retrySaves() { recovered.value = false; automaticRetryUsed = true; void saves?.retry(); }
function retryEpisodeSync() { if (episodeRetry && !saves?.pending().length) saves?.enqueue({ ...episodeRetry, retry: true }); }
function restoreQueue() {
  const account = status.value?.account;
  const nextKey = account ? `rezka.pending.${status.value?.mirror}.${account.id}` : '';
  if (nextKey === persistenceKey) return;
  if (retryTimer) clearTimeout(retryTimer);
  if (persistenceKey) {
    try { const pending = saves?.pending() || []; if (pending.length) localStorage.setItem(persistenceKey, JSON.stringify(pending)); else localStorage.removeItem(persistenceKey); } catch { /* Keep account-scoped queue in memory until the status transition finishes. */ }
  }
  persistenceKey = '';
  saves?.clear(); saves = undefined; pendingPositions.value = []; recovered.value = false; automaticRetryUsed = false;
  persistenceKey = nextKey;
  if (!nextKey) return;
  saves = createAccountQueue();
  try {
    const pending: unknown = JSON.parse(localStorage.getItem(nextKey) || '[]');
    if (Array.isArray(pending)) {
      const valid = pending.filter((item): item is SaveProgress => item && typeof item.id === 'string' && typeof item.position === 'number' && Number.isFinite(item.position) && typeof item.duration === 'number' && item.duration > 0);
      if (valid.length) {
        saves.restore(valid.map(value => ({ ...value, localOnly: true })));
        // Recover the last local snapshot without replaying an old episode to HDRezka.
        queueMicrotask(() => { if (persistenceKey === nextKey && !changingAccount) void saves?.retry(); });
      }
    }
  } catch { /* Invalid local cache never replaces server progress. */ }
}
async function recoverAccount(owner: number) {
  if (owner !== accountVersion || changingAccount || !status.value?.account || authRecoveryVersion === owner) return;
  authRecoveryVersion = owner;
  try {
    const value = await api.call('status', {});
    if (owner === accountVersion && !changingAccount) await applyStatus(value);
  } catch (error) {
    if (owner === accountVersion && status.value) {
      bootstrapError.value = message(error);
      await applyStatus({ ...status.value, account: null, capabilities: { progress: false, watched: false, episodeSync: false } });
      focusFirst(document.querySelector('.boot-screen') || document);
    }
  } finally { if (authRecoveryVersion === owner) authRecoveryVersion = -1; }
}
async function applyStatus(value: Status) {
  const changed = status.value?.account?.id !== value.account?.id || status.value?.mirror !== value.mirror;
  const opened = status.value?.signInRequired && !value.signInRequired;
  if (changed) {
    changingAccount = true; accountVersion++;
    beginRequest(); if (searchTimer) clearTimeout(searchTimer); if (retryTimer) clearTimeout(retryTimer);
    playerOpen.value = false;
    const publicOrigin = status.value?.mirror === value.mirror && route.value.name === 'profile' ? [...history].reverse().find(item => item.name !== 'profile' && item.name !== 'bookmarks') : undefined;
    cache.clear(); snapshots.clear(); history.length = 0;
    if (publicOrigin) history.push(publicOrigin);
    cards.value = []; lists.value = []; selectedList.value = ''; updates.value = undefined; updatesScope.value = 'mine'; details.value = undefined; person.value = undefined; detailSummary.value = undefined; requestedContinue = undefined;
    translator.value = ''; selectedSeason.value = 1; selectedEpisode.value = undefined; selectedScheduleSeason.value = undefined; scheduleExpanded.value = false; partsExpanded.value = false;
    query.value = ''; searchedQuery.value = ''; suggestions.value = []; page.value = 1; hasMore.value = false; loadMoreFailed.value = false;
    loading.value = false; screenError.value = ''; listsError.value = ''; detailBookmarked.value = undefined; confirmedBookmarks.clear(); bookmarksComplete.value = false;
    watchedPending.clear(); watchedDesired.clear(); watchedFailures.clear(); watchedNote.value = '';
    episodeRetry = undefined; episodeSyncError.value = '';
    modalToken++; modal.value = null; modalOrigin = null; modalError.value = ''; modalBusy.value = false;
    trailerToken++; trailerController.abort(); trailerOpen.value = false; trailerLoading.value = false; trailerUrl.value = ''; trailerStarted.value = false; trailerError.value = ''; trailerOrigin = null;
    shelves.forEach(shelf => { shelf.items = []; shelf.error = ''; shelf.loading = false; });
    takeShelves(value.mirror); listsAt = 0;
    if (route.value.name !== 'profile' && route.value.name !== 'settings') route.value = { name: 'home', title: 'Home' };
    // Unmount the old player and settle its in-flight write before switching queues.
    await nextTick(); await saves?.idle();
    if (!value.account) saves?.clear();
  }
  status.value = value; statusAt = Date.now(); mirror.value = value.mirror; searchHistory.value = readSearchHistory();
  const owner = accountVersion;
  // Never await recovery from a failed save: applyStatus waits for that write to settle.
  api.onAuthRequired = () => { void recoverAccount(owner); };
  restoreQueue(); changingAccount = false;
  if (value.signInRequired) route.value = { name: 'profile', title: 'Profile' };
  else if (opened && route.value.name === 'profile') route.value = { name: 'home', title: 'Home' };
  const last = reopening; reopening = undefined;
  if (last && !value.signInRequired && last.mirror === value.mirror && last.account === (value.account?.id || '')) await reopen(last);
  else await loadRoute();
}
/** The TV may close the app while another one is open. The next start goes back to what was playing. */
async function reopen({ content, translatorId, season, episode, position }: Playing) {
  history.push({ name: 'home', title: 'Home' });
  detailSummary.value = content;
  requestedContinue = { id: content.id, url: content.url, translatorId, season, episode, position: null, completed: false };
  route.value = { name: 'details', title: content.title, url: content.url };
  await loadRoute();
  if (route.value.url !== content.url || details.value?.url !== content.url || translator.value !== translatorId || chosenEpisode.value?.season !== season || chosenEpisode.value?.episode !== episode) return;
  startAt.value = position;
  await play();
  if (!playerOpen.value) startAt.value = undefined;
}
function rememberPlaying(position: number | null) {
  if (position === null) { forgetPlaying(); return; }
  const item = details.value;
  if (!item || !status.value || !playerOpen.value) return;
  savePlaying({ mirror: status.value.mirror, account: status.value.account?.id || '', content: { id: item.id, url: item.url, title: item.title, type: item.type }, translatorId: translator.value, season: chosenEpisode.value?.season, episode: chosenEpisode.value?.episode, position });
}
async function initialize(newMirror = '') {
  initializing.value = true; bootstrapError.value = ''; accountError.value = '';
  try {
    await saves?.idle();
    const value = newMirror ? await api.call('configure', { mirror: newMirror }) : await api.call('status', {});
    initializing.value = false;
    await applyStatus(value);
  } catch (error) { bootstrapError.value = message(error); mirror.value = newMirror || savedMirror() || mirror.value || mirrors.value[0]!.value; }
  finally { initializing.value = false; await nextTick(); if (bootstrapError.value) focusFirst(document.querySelector('.boot-screen') || document); }
}
async function login() {
  if (!username.value.trim() || !password.value || loginBusy.value) return;
  loginBusy.value = true; accountError.value = '';
  const secret = password.value;
  if (retryTimer) clearTimeout(retryTimer);
  try {
    await saves?.idle();
    const result = await api.call('login', { username: username.value.trim(), password: secret });
    if (!result.account) throw new Error(t('The server did not confirm the sign-in. Check your account details.'));
    await applyStatus(result);
  } catch (error) { accountError.value = message(error); }
  finally { password.value = ''; loginBusy.value = false; }
}
async function changeMirror(value: string) {
  if (value === mirror.value && !bootstrapError.value) return;
  await saves?.idle();
  if (saves?.pending().length) { accountError.value = t('First save or delete the progress queue in the notification. Then you can change the mirror.'); return; }
  await initialize(value);
}
function capture() {
  snapshots.set(routeKey(route.value), {
    focus: (document.activeElement as HTMLElement)?.dataset.navId || '', scroll: scroller.value?.scrollTop || 0,
    rows: [...(scroller.value?.querySelectorAll<HTMLElement>('.poster-row') || [])].map(row => row.scrollLeft),
    ...(route.value.name === 'details' ? { detail: { summary: detailSummary.value ? { ...detailSummary.value } : undefined, season: selectedSeason.value, episode: selectedEpisode.value, scheduleSeason: selectedScheduleSeason.value, scheduleExpanded: scheduleExpanded.value, partsExpanded: partsExpanded.value } } : {}),
  });
}
async function restoreFocus() {
  await nextTick();
  const snapshot = snapshots.get(routeKey(route.value));
  if (scroller.value) {
    scroller.value.scrollTop = snapshot?.scroll || 0;
    [...scroller.value.querySelectorAll<HTMLElement>('.poster-row')].forEach((row, index) => { row.scrollLeft = snapshot?.rows[index] || 0; });
  }
  const target = snapshot?.focus ? [...document.querySelectorAll<HTMLElement>('[data-nav-id]')].find(item => item.dataset.navId === snapshot.focus) : null;
  if (target) target.focus({ preventScroll: true }); else if (!playerOpen.value && !modal.value) focusContent();
  return !!target;
}
function focusContent() {
  // A catalog opens on its titles; its filters are one step up.
  const first = route.value.name === 'updates' ? scroller.value?.querySelector<HTMLElement>('.error-box button,.update-row') : route.value.name === 'catalog' ? scroller.value?.querySelector<HTMLElement>('.error-box button,.poster-grid .poster-card') : null;
  if (first) first.focus({ preventScroll: true }); else focusFirst(scroller.value || document);
}
async function filterCatalog(change: { genre?: string; sort?: CatalogSort; year?: number }) {
  const target = { ...route.value, ...change };
  if (target.sort !== 'best') delete target.year;
  if (routeKey(target) === routeKey(route.value)) return;
  // Replaces the current screen, so Back leaves the catalog instead of undoing each choice.
  route.value = target; snapshots.delete(routeKey(target));
  if (scroller.value) scroller.value.scrollTop = 0;
  const version = beginRequest(), cached = cache.get(routeKey(target));
  cards.value = cached?.items || []; page.value = cached?.page || 1; hasMore.value = cached?.hasMore || false;
  loading.value = false; screenError.value = ''; loadMoreFailed.value = false;
  if (cached) { await nextTick(); maybeLoadMore(); } else await loadCards(false, version);
}
async function navigate(target: Route, push = true, captured = false) {
  if (initializing.value || bootstrapError.value) return;
  if (status.value?.signInRequired && target.name !== 'settings') target = { name: 'profile', title: 'Profile' };
  if (routeKey(route.value) === routeKey(target) && target.name !== 'details') {
    snapshots.delete(routeKey(target));
    scroller.value?.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    await nextTick(); focusContent(); return;
  }
  if (!captured) capture();
  if (push) { history.push({ ...route.value }); snapshots.delete(routeKey(target)); }
  route.value = target; screenError.value = '';
  if (push) { await nextTick(); if (scroller.value) scroller.value.scrollTop = 0; }
  await loadRoute(!push);
}
function beginRequest() {
  emptyPages = 0; stoppedEarly.value = false;
  screenController.abort(); screenController = new AbortController();
  sourceController.abort(); sourceKey = ''; sourceRequest = undefined;
  preparedSource.value = undefined; sourceError.value = '';
  return ++requestVersion;
}
async function loadRoute(restoreAtStart = false) {
  if (initializing.value || bootstrapError.value) return;
  const inputAtStart = inputVersion;
  const version = beginRequest();
  let restoredTarget = false;
  loading.value = false; loadMoreFailed.value = false;
  if (route.value.name === 'home') { if (restoreAtStart) restoredTarget = await restoreFocus(); await Promise.all(visibleShelves.value.filter(shelf => !shelfFresh(shelf)).map(shelf => loadShelf(shelf, version))); }
  else if (route.value.name === 'profile') { if (restoreAtStart) restoredTarget = await restoreFocus(); if (Date.now() - statusAt < 10 * minutes) accountLoading.value = false; else await refreshAccount(version); }
  else if (route.value.name === 'details') {
    const saved = restoreAtStart ? snapshots.get(routeKey(route.value))?.detail : undefined;
    if (saved) {
      detailSummary.value = saved.summary ? { ...saved.summary } : undefined;
      selectedSeason.value = saved.season; selectedEpisode.value = saved.episode; selectedScheduleSeason.value = saved.scheduleSeason; scheduleExpanded.value = saved.scheduleExpanded; partsExpanded.value = saved.partsExpanded;
    }
    if (restoreAtStart) restoredTarget = await restoreFocus();
    await loadDetails(version, undefined, !!saved);
  }
  else if (route.value.name === 'person') { if (restoreAtStart) restoredTarget = await restoreFocus(); await loadPerson(version); }
  else if (route.value.name === 'updates') {
    // One load reads several pages of the site, so it is kept for a while.
    const fresh = updates.value && Date.now() - updatesAt < 60 * minutes;
    if (!fresh) updates.value = undefined;
    if (restoreAtStart) restoredTarget = await restoreFocus();
    if (!fresh) await loadUpdates(version);
  }
  else if (route.value.name === 'catalog' || route.value.name === 'collections' || route.value.name === 'bookmarks' || route.value.name === 'continue') {
    const cached = cache.get(routeKey(route.value));
    cards.value = cached?.items || []; page.value = cached?.page || 1; hasMore.value = cached?.hasMore || false;
    loading.value = !cached;
    if (restoreAtStart) restoredTarget = await restoreFocus();
    if (route.value.name === 'bookmarks') await loadLists();
    if (version !== requestVersion) return;
    if (!cached) await loadCards(false, version);
    else { loading.value = false; screenError.value = ''; }
  } else if (route.value.name === 'search') {
    const searchRouteKey = routeKey(route.value);
    const cached = cache.get(routeKey(route.value));
    if (cached && searchedQuery.value && searchedQuery.value === query.value.trim()) { cards.value = cached.items; page.value = cached.page; hasMore.value = cached.hasMore; loading.value = false; await restoreFocus(); maybeLoadMore(); return; }
    cards.value = []; hasMore.value = false;
    const restoredSearchTarget = await restoreFocus();
    if (suggestions.value.length) return;
    if (query.value.trim()) await search();
    if (restoreAtStart && !restoredSearchTarget && inputAtStart === inputVersion && routeKey(route.value) === searchRouteKey) await restoreFocus();
    return;
  }
  if (version === requestVersion && inputAtStart === inputVersion) {
    if (!restoreAtStart || !restoredTarget || !scroller.value?.contains(document.activeElement)) await restoreFocus();
    maybeLoadMore();
  }
}
async function refreshAccount(version = requestVersion) {
  const owner = accountVersion;
  accountLoading.value = true;
  accountError.value = '';
  try {
    const result = await api.call('status', {}, { signal: screenController.signal });
    if (owner !== accountVersion || version !== requestVersion) return;
    if (result.account?.id !== status.value?.account?.id || result.mirror !== status.value?.mirror) await applyStatus(result);
    else { status.value = result; statusAt = Date.now(); }
  } catch (error) { if (owner === accountVersion && version === requestVersion && !screenController.signal.aborted) accountError.value = message(error); }
  finally { if (version === requestVersion) accountLoading.value = false; }
}
async function loadUpdates(version = requestVersion) {
  loading.value = true; screenError.value = '';
  try {
    const result = await api.call('newEpisodes', {}, { signal: screenController.signal });
    if (version !== requestVersion) return;
    updates.value = result.items; updatesPartial.value = !!result.partial; updatesAt = Date.now();
  } catch (error) { if (version === requestVersion && !screenController.signal.aborted) screenError.value = message(error); }
  finally { if (version === requestVersion) loading.value = false; }
}
async function retryUpdates() { await loadUpdates(beginRequest()); await nextTick(); if (document.activeElement === document.body) focusContent(); }
function openUpdate(item: EpisodeUpdate) { void openContent({ id: item.id, url: item.url, title: item.title, type: 'series', progress: { id: item.id, url: item.url, season: item.season, episode: item.episode, position: null, completed: false } }); }
async function loadShelf(shelf: Shelf, version = requestVersion) {
  const shelfRequest = (shelfRequests.get(shelf.id) || 0) + 1;
  shelfRequests.set(shelf.id, shelfRequest);
  const current = () => version === requestVersion && shelfRequests.get(shelf.id) === shelfRequest;
  shelf.loading = true; shelf.error = ''; shelfTimes.delete(shelf.id);
  try {
    const options = { signal: screenController.signal };
    const result = shelf.id === 'continue' ? await api.call('continueWatching', { page: 1 }, options) : shelf.id === 'bookmarks' ? await api.call('bookmarks', { page: 1 }, options) : await api.call('catalog', { sort: shelf.id, page: 1 }, options);
    if (current()) {
      shelf.items = result.items; shelfTimes.set(shelf.id, Date.now());
      if (keptShelves.includes(shelf.id)) keepShelves();
      if (shelf.id === 'bookmarks') {
        bookmarksComplete.value = !result.hasMore;
        if (bookmarksComplete.value) confirmedBookmarks.clear();
        result.items.forEach(item => confirmedBookmarks.add(item.id));
      }
    }
  } catch (error) { if (current() && !screenController.signal.aborted) shelf.error = message(error); }
  finally { if (current()) shelf.loading = false; }
}
function seeAll(shelf: Shelf) {
  void navigate(shelf.id === 'continue' || shelf.id === 'bookmarks' ? { name: shelf.id, title: shelf.title } : { name: 'catalog', title: 'Films and series', sort: shelf.id });
}
async function loadCards(more = false, version = requestVersion) {
  if (more && (loading.value || !hasMore.value || cards.value.length >= maxCards)) return;
  loading.value = true; screenError.value = ''; loadMoreFailed.value = false;
  let succeeded = false;
  const targetPage = more ? page.value + 1 : 1;
  const snapshot = { ...route.value };
  const listId = selectedList.value;
  const key = routeKey(snapshot, listId);
  try {
    const options = { signal: screenController.signal };
    const result = snapshot.name === 'search' ? await api.call('search', { query: searchedQuery.value, page: targetPage }, options) : snapshot.name === 'bookmarks' ? await api.call('bookmarks', { listId: listId || undefined, page: targetPage }, options) : snapshot.name === 'continue' ? await api.call('continueWatching', { page: targetPage }, options) : snapshot.name === 'collections' ? await api.call('collections', { page: targetPage }, options) : await api.call('catalog', { ...(snapshot.collection ? { collection: snapshot.collection } : { category: snapshot.category }), ...(snapshot.genre ? { genre: snapshot.genre } : {}), page: targetPage, sort: snapshot.sort || 'new', ...(snapshot.year ? { year: snapshot.year } : {}) }, options);
    if (version !== requestVersion) return;
    const before = more ? cards.value : [], ids = new Set(before.map(item => item.id));
    const added = result.items.filter(item => !ids.has(item.id)).slice(0, maxCards - before.length);
    cards.value = [...before, ...added];
    emptyPages = added.length ? 0 : more ? emptyPages + 1 : 1;
    page.value = result.page; hasMore.value = result.hasMore && cards.value.length < maxCards && emptyPages < 3;
    stoppedEarly.value = result.hasMore && cards.value.length < maxCards && emptyPages >= 3;
    if (snapshot.name === 'bookmarks') {
      if (!listId) bookmarksComplete.value = !result.hasMore;
      if (!listId && bookmarksComplete.value) confirmedBookmarks.clear();
      cards.value.forEach(item => confirmedBookmarks.add(item.id));
    }
    // Continue watching changes with every film watched.
    if (snapshot.name !== 'continue') cache.set(key, { ...result, items: cards.value, hasMore: result.hasMore && cards.value.length < maxCards });
    if (cache.size > 8) cache.delete(cache.keys().next().value!);
    succeeded = true;
  } catch (error) { if (version === requestVersion && !screenController.signal.aborted) { screenError.value = message(error); loadMoreFailed.value = more; if (more) void nextTick(() => scroller.value?.querySelector('.pagination-error')?.scrollIntoView({ block: 'nearest' })); } }
  finally { if (version === requestVersion) { loading.value = false; if (succeeded) void nextTick(maybeLoadMore); } }
}
function lookFurther() {
  emptyPages = 0; stoppedEarly.value = false; hasMore.value = true;
  void loadCards(true);
}
/** The site has no more pages, so the user knows the list did not just stop. */
const listEnded = computed(() => !hasMore.value && !stoppedEarly.value && !loading.value && !screenError.value && cards.value.length > 0 && cards.value.length < maxCards);
function maybeLoadMore() {
  const root = scroller.value;
  // A filtered list may stay short however much is loaded, so then the user asks for more.
  if (!root || filtering.value || !['catalog', 'collections', 'search', 'bookmarks', 'continue'].includes(route.value.name) || loading.value || screenError.value || !hasMore.value || cards.value.length >= maxCards) return;
  if (root.scrollHeight - root.scrollTop - root.clientHeight <= root.clientHeight * .6) void loadCards(true);
}
function retryCards() {
  if (loadMoreFailed.value) {
    scroller.value?.querySelector<HTMLElement>('.poster-grid .poster-card:last-child')?.focus({ preventScroll: true });
    void loadCards(true);
  } else void loadCards(false, beginRequest());
}
async function search(remember = false) {
  if (searchTimer) clearTimeout(searchTimer);
  clearSearchFilters(); suggestions.value = [];
  const version = beginRequest(); searchedQuery.value = query.value.trim(); cards.value = []; screenError.value = ''; hasMore.value = false; loadMoreFailed.value = false;
  if (!searchedQuery.value) { loading.value = false; return; }
  if (remember) rememberSearch(searchedQuery.value);
  await loadCards(false, version);
}
function repeatSearch(value: string) { query.value = value; void search(true); }
function focusSearchElement(event: KeyboardEvent, selector: string) {
  const target = document.querySelector<HTMLElement>(selector);
  if (!target) return;
  event.preventDefault(); event.stopPropagation(); target.focus({ preventScroll: true });
}
const belowSearch = '.search-suggestion,.search-history-query,.search-filters .tv-select-trigger,.poster-grid .poster-card';
const belowHistory = '.search-filters .tv-select-trigger,.poster-grid .poster-card';
function navigateSearchInput(event: KeyboardEvent) {
  if (event.key === 'ArrowDown') { focusSearchElement(event, belowSearch); return; }
  const input = event.currentTarget as HTMLInputElement;
  if (event.key === 'ArrowRight' && input.selectionStart === input.value.length && input.selectionEnd === input.value.length) focusSearchElement(event, '[data-nav-id="search-submit"]');
}
function navigateSearchHistory(event: KeyboardEvent) {
  const current = event.currentTarget as HTMLElement;
  const items = [...document.querySelectorAll<HTMLElement>('.search-history-query')];
  const index = items.indexOf(current);
  if (event.key === 'ArrowUp') focusSearchElement(event, '[data-nav-id="search-submit"]');
  else if (event.key === 'ArrowDown') focusSearchElement(event, belowHistory);
  else if (event.key === 'ArrowRight') focusSearchElement(event, index < items.length - 1 ? `.search-history-query:nth-child(${index + 2})` : '[data-nav-id="search-clear"]');
  else if (event.key === 'ArrowLeft' && index > 0) focusSearchElement(event, `.search-history-query:nth-child(${index})`);
}
function clearSearchFilters() { facetNames.forEach(name => { searchFilters[name] = ''; }); }
function filterSearch(name: Facet, value: string) { searchFilters[name] = value; void nextTick(maybeLoadMore); }
function leaveSearchFilters(event: KeyboardEvent) { focusSearchElement(event, document.querySelector('.search-history-query') ? '.search-history-query' : '[data-nav-id="search-submit"]'); }
// Typing only asks for suggestions; the full search waits for Find.
function scheduleSuggestions() {
  if (searchTimer) clearTimeout(searchTimer);
  beginRequest(); clearSearchFilters();
  searchedQuery.value = ''; cards.value = []; hasMore.value = false; loading.value = false; screenError.value = ''; loadMoreFailed.value = false;
  if (query.value.trim().length < 2) { suggestions.value = []; return; }
  searchTimer = setTimeout(() => { if (route.value.name === 'search') void suggest(); }, 500);
}
async function suggest() {
  const version = beginRequest();
  try {
    const result = await api.call('suggest', { query: query.value.trim() }, { signal: screenController.signal });
    if (version === requestVersion) suggestions.value = result.items;
  } catch { if (version === requestVersion) suggestions.value = []; /* Find still works, and reports what is wrong. */ }
}
// The original name finds it again, whatever language it was shown in.
function openSuggestion(item: Content) { rememberSearch(item.originalTitle?.split(' / ')[0] || item.title); void openContent(item); }
async function loadLists() {
  listsError.value = '';
  if (Date.now() - listsAt < 10 * minutes) return;
  const version = accountVersion;
  const signal = screenController.signal;
  try { const result = await api.call('bookmarkLists', {}, { signal }); if (version === accountVersion && !signal.aborted) { lists.value = result; listsAt = Date.now(); } }
  catch (error) { if (version === accountVersion && !signal.aborted) listsError.value = message(error); }
}
async function openPerson(item: PersonSummary) {
  person.value = undefined;
  await navigate({ name: 'person', title: item.name, url: item.url });
}
async function loadPerson(version = requestVersion) {
  if (person.value?.url === route.value.url) { loading.value = false; return; }
  loading.value = true; screenError.value = '';
  try {
    const value = await api.call('person', { url: route.value.url! }, { signal: screenController.signal });
    if (version === requestVersion) person.value = value;
  } catch (error) { if (version === requestVersion && !screenController.signal.aborted) screenError.value = message(error); }
  finally { if (version === requestVersion) loading.value = false; }
}
async function openContent(item: Content | ContinueItem) {
  if (item.type === 'collection') { await navigate({ name: 'catalog', title: item.title, collection: item.id }); return; }
  capture();
  // From any list, a title that is being watched opens where it was left.
  requestedContinue = 'progress' in item ? item.progress : (shelves.find(shelf => shelf.id === 'continue')!.items as ContinueItem[]).find(watched => watched.id === item.id)?.progress;
  detailSummary.value = { id: item.id, url: item.url, title: item.title, type: item.type, meta: item.meta, status: item.status };
  const bookmarked = route.value.name === 'bookmarks' || confirmedBookmarks.has(item.id) || !!shelves.find(shelf => shelf.id === 'bookmarks')?.items.some(bookmark => bookmark.id === item.id);
  detailBookmarked.value = bookmarked ? true : bookmarksComplete.value ? false : undefined;
  details.value = undefined;
  selectedScheduleSeason.value = undefined;
  scheduleExpanded.value = false;
  partsExpanded.value = false;
  descriptionExpanded.value = false;
  await navigate({ name: 'details', title: item.title, url: item.url }, true, true);
}
async function loadDetails(version = requestVersion, requestedTranslator?: string, preserveEpisode = false) {
  loading.value = true; screenError.value = '';
  try {
    const value = await api.call('details', { url: route.value.url!, translatorId: requestedTranslator }, { signal: screenController.signal });
    if (version !== requestVersion) return;
    details.value = value;
    const desired = requestedTranslator || selectTranslator(value.translators, preferences.translatorId, requestedContinue?.translatorId || requestedContinue?.providerTranslatorId, value.selectedTranslatorId);
    translator.value = value.translators.find(item => item.id === desired)?.id || value.selectedTranslatorId || value.translators[0]?.id || '';
    if (!requestedTranslator && desired && translator.value === desired && (value.selectedTranslatorId || value.translators[0]?.id) !== desired) { await loadDetails(version, desired, preserveEpisode); return; }
    const wanted = preserveEpisode ? { season: selectedSeason.value, episode: selectedEpisode.value } : requestedContinue;
    const found = value.episodes.find(item => item.season === wanted?.season && item.episode === wanted?.episode);
    // An episode left during its credits is finished, so the next one is up.
    const finished = !preserveEpisode && requestedContinue && (requestedContinue.completed || nearEnd(requestedContinue.position || 0, requestedContinue.duration || 0));
    const selected = found && finished && nextEpisode(value.episodes, found.season, found.episode) || found || value.episodes.find(item => !item.watched) || value.episodes[0];
    selectedSeason.value = selected?.season || 1; selectedEpisode.value = selected?.episode;
    if (!value.schedule?.some(item => item.season === selectedScheduleSeason.value)) { selectedScheduleSeason.value = value.schedule?.[0]?.season; scheduleExpanded.value = false; }
  } catch (error) { if (version === requestVersion && !screenController.signal.aborted) screenError.value = message(error); }
  finally { if (version === requestVersion) loading.value = false; }
}
function partYear(item: NonNullable<Details['parts']>[number]) { return item.year?.replace(/\s*год.*$/iu, '') || t('Year unknown'); }
async function toggleFranchiseParts(event: MouseEvent) {
  const toggle = event.currentTarget as HTMLButtonElement;
  const visible = visibleFranchiseParts.value.length;
  partsExpanded.value = !partsExpanded.value;
  await nextTick();
  const rows = [...toggle.closest('.detail-parts')!.querySelectorAll<HTMLButtonElement>('.franchise-row')];
  const target = partsExpanded.value ? rows.slice(visible).find(row => !row.disabled) || toggle : toggle;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
async function setEpisodeWatched(change: WatchedChange) {
  const key = watchedKey(change);
  if (!status.value?.account || !status.value.capabilities.watched) return;
  if (watchedPending.has(key)) { watchedDesired.set(key, change); return; }
  const version = accountVersion;
  watchedPending.add(key); watchedNote.value = '';
  try {
    await api.call('setEpisodeWatched', change);
    if (version !== accountVersion) return;
    watchedFailures.delete(key);
    watchedNote.value = t(change.watched ? 'Season {season}, episode {episode}: marked as watched in your account.' : 'Season {season}, episode {episode}: watched mark removed in your account.', { season: change.season, episode: change.episode });
    // The site has confirmed it, so the page is not loaded once more.
    if (details.value?.url === change.url) {
      const selected = details.value.episodes.find(item => item.season === change.season && item.episode === change.episode);
      if (selected) selected.watched = change.watched;
    }
    const shelf = shelves.find(item => item.id === 'continue');
    shelfTimes.delete('continue');
    if (shelf && route.value.name === 'home') void loadShelf(shelf);
  } catch (error) {
    if (version !== accountVersion) return;
    watchedFailures.set(key, { change, error: t('The mark was not saved (season {season}, episode {episode}). {error}', { season: change.season, episode: change.episode, error: message(error) }) });
  } finally {
    if (version === accountVersion) {
      watchedPending.delete(key);
      const desired = watchedDesired.get(key); watchedDesired.delete(key);
      if (desired && desired.watched !== change.watched) void setEpisodeWatched(desired);
    }
  }
}
function retryWatched() { for (const item of watchedFailures.values()) void setEpisodeWatched(item.change); }
function focusVoiceover(event: KeyboardEvent) {
  const target = (event.currentTarget as HTMLElement).closest('.detail-info')?.querySelector<HTMLButtonElement>('.detail-selectors [role="combobox"]:not(:disabled)');
  if (!target) return;
  event.preventDefault(); event.stopPropagation(); target.focus({ preventScroll: true });
}
function focusWatch(event: KeyboardEvent) {
  const target = (event.currentTarget as HTMLElement).closest('.detail-info')?.querySelector<HTMLButtonElement>('[data-nav-id="detail-play"]:not(:disabled)');
  if (!target) return;
  event.preventDefault(); event.stopPropagation(); target.focus({ preventScroll: true });
}
/** Down from the last row of episodes. From the rows above it goes to the next row, as in any grid. */
function leaveEpisodes(event: KeyboardEvent) {
  const current = event.currentTarget as HTMLElement, bottom = current.getBoundingClientRect().bottom;
  if (![...current.parentElement!.children].some(item => item.getBoundingClientRect().top >= bottom)) focusSchedule(event);
}
function focusSchedule(event: KeyboardEvent) {
  const target = (event.currentTarget as HTMLElement).closest('.title-detail')?.querySelector<HTMLButtonElement>('.detail-schedule [role="combobox"]:not(:disabled),.detail-schedule .schedule-toggle:not(:disabled)');
  if (!target) return;
  event.preventDefault(); event.stopPropagation(); target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
async function changeTranslator() { updatePreferences({ ...preferences, translatorId: translator.value }); await loadDetails(beginRequest(), translator.value, true); }
function changeSeason() { selectedEpisode.value = episodes.value[0]?.episode; }
function changeScheduleSeason(value: string | number) { selectedScheduleSeason.value = Number(value); scheduleExpanded.value = false; }
async function prepareSource(force = false): Promise<PlaybackSource | undefined> {
  const key = selectionKey.value;
  if (!key || !details.value || route.value.name !== 'details' || playerOpen.value) return;
  if (!force && key === sourceKey) return sourceRequest || preparedSource.value;
  sourceController.abort(); sourceController = new AbortController();
  const signal = sourceController.signal;
  sourceKey = key; preparedSource.value = undefined; sourceError.value = '';
  const params = { id: details.value.id, url: details.value.url, favs: details.value.favs, translatorId: translator.value, season: chosenEpisode.value?.season, episode: chosenEpisode.value?.episode };
  sourceRequest = api.call('streams', params, { signal }).then(value => {
    if (signal.aborted || key !== selectionKey.value) return;
    preparedSource.value = value;
    return value;
  }).catch(error => {
    if (!signal.aborted && key === selectionKey.value) sourceError.value = message(error);
    return undefined;
  }).finally(() => { if (!signal.aborted) sourceRequest = undefined; });
  return sourceRequest;
}
// The video is asked for by Watch alone: looking at titles and episodes costs no request for their videos.
watch(selectionKey, () => { sourceController.abort(); sourceKey = ''; sourceRequest = undefined; preparedSource.value = undefined; sourceError.value = ''; });
async function play() {
  if (!details.value || !selectionKey.value || playStarting.value || trailerOpen.value) return;
  const key = selectionKey.value;
  const dialogVersion = modalToken;
  capture(); playStarting.value = true;
  try {
    const source = await prepareSource(!!sourceError.value);
    if (!source || key !== selectionKey.value || route.value.name !== 'details' || dialogVersion !== modalToken || trailerOpen.value) return;
    playbackSource.value = source;
    updatePreferences({ ...preferences, translatorId: translator.value }); playerOpen.value = true;
  } finally {
    playStarting.value = false;
    if (sourceError.value) { await nextTick(); document.querySelector<HTMLElement>('.detail-source-error button')?.focus({ preventScroll: true }); }
  }
}
function updatePlaybackSelection(value: { details: Details; translatorId: string; episode?: Episode }) {
  details.value = value.details; translator.value = value.translatorId;
  selectedSeason.value = value.episode?.season || 1; selectedEpisode.value = value.episode?.episode;
  requestedContinue = undefined;
}
function detailPosterFailed(event: Event) { const image = event.target as HTMLImageElement; if (!posterFailed(image.src)) image.style.display = 'none'; }
async function closePlayer() { sourceKey = ''; playbackSource.value = undefined; playerOpen.value = false; await restoreFocus(); }
async function openTrailer() {
  if (!details.value?.trailerAvailable || trailerOpen.value || playStarting.value || playerOpen.value) return;
  const selected = details.value;
  const token = ++trailerToken;
  trailerController.abort(); trailerController = new AbortController();
  trailerOrigin = document.activeElement as HTMLElement;
  trailerOpen.value = true; trailerLoading.value = true; trailerUrl.value = ''; trailerStarted.value = false; trailerError.value = '';
  await nextTick(); focusFirst(document.querySelector('.trailer-backdrop') || document);
  try {
    const result = await api.call('trailer', { id: selected.id, url: selected.url }, { signal: trailerController.signal });
    if (token === trailerToken && trailerOpen.value) {
      trailerUrl.value = result.url;
      await nextTick(); document.querySelector<HTMLButtonElement>('[data-nav-id="trailer-start"]')?.focus({ preventScroll: true });
    }
  } catch (error) {
    if (token === trailerToken && trailerOpen.value && !trailerController.signal.aborted) trailerError.value = message(error);
  } finally { if (token === trailerToken) trailerLoading.value = false; }
}
async function startTrailer() {
  if (!trailerOpen.value || !trailerUrl.value || trailerStarted.value) return;
  trailerStarted.value = true;
  await nextTick(); document.querySelector<HTMLButtonElement>('[data-nav-id="trailer-close"]')?.focus({ preventScroll: true });
}
async function closeTrailer() {
  trailerToken++; trailerController.abort(); trailerOpen.value = false; trailerLoading.value = false; trailerUrl.value = ''; trailerStarted.value = false; trailerError.value = '';
  await nextTick(); trailerOrigin?.focus({ preventScroll: true });
}
async function openModal(value: typeof modal.value) {
  const token = ++modalToken;
  modalOrigin = document.activeElement as HTMLElement; modal.value = value; modalError.value = '';
  if (value === 'bookmark') { await loadLists(); if (!selectedList.value) selectedList.value = lists.value[0]?.id || ''; }
  if (token !== modalToken) return;
  await nextTick(); focusFirst(document.querySelector('.modal-backdrop') || document);
}
async function closeModal() { modalToken++; modal.value = null; await nextTick(); if (modalOrigin && !modalOrigin.isConnected) focusContent(); else modalOrigin?.focus({ preventScroll: true }); }
function editList(value: 'list-new' | 'list-rename' | 'list-delete') { listName.value = value === 'list-rename' ? currentList.value?.name || '' : ''; newListForTitle = false; void openModal(value); }
let newListForTitle = false;
// From the dialog that adds a title to a list, and back to it.
async function switchModal(value: 'bookmark' | 'list-new') { modal.value = value; newListForTitle = value === 'list-new'; listName.value = ''; modalError.value = ''; await nextTick(); focusFirst(document.querySelector('.modal-backdrop') || document); }
async function saveList() {
  const kind = modal.value, list = currentList.value, name = listName.value.trim();
  if (modalBusy.value || kind !== 'list-delete' && !name || kind !== 'list-new' && !list) return;
  modalBusy.value = true; modalError.value = '';
  const token = modalToken, version = accountVersion;
  try {
    const result = kind === 'list-new' ? await api.call('createBookmarkList', { name }) : kind === 'list-rename' ? await api.call('renameBookmarkList', { listId: list!.id, name }) : await api.call('deleteBookmarkList', { listId: list!.id, name: list!.name });
    if (version !== accountVersion) return;
    lists.value = result.lists; listsError.value = '';
    if (kind !== 'list-rename') selectedList.value = kind === 'list-new' ? result.id : '';
    if (kind === 'list-delete') forgetBookmarks(true);
    if (token !== modalToken) return;
    if (newListForTitle) { modalBusy.value = false; await switchModal('bookmark'); return; }
    await closeModal();
    if (route.value.name === 'bookmarks' && kind !== 'list-rename') await loadCards(false, beginRequest());
  } catch (error) { if (version === accountVersion && token === modalToken) modalError.value = message(error); }
  finally { if (version === accountVersion) modalBusy.value = false; }
}
/** Bookmarks changed on the site, so everything kept about them is out of date. */
function forgetBookmarks(membership = false) {
  for (const key of cache.keys()) if (key.startsWith('bookmarks:')) cache.delete(key);
  for (const key of snapshots.keys()) if (key.startsWith('bookmarks:')) snapshots.delete(key);
  updates.value = undefined; shelfTimes.delete('bookmarks');
  const shelf = shelves.find(item => item.id === 'bookmarks')!;
  if (route.value.name === 'home') void loadShelf(shelf); else shelf.items = [];
  if (membership) { confirmedBookmarks.clear(); bookmarksComplete.value = false; }
}
async function setBookmark(added: boolean) {
  if (!details.value || !selectedList.value) return;
  modalBusy.value = true; modalError.value = '';
  const detailId = details.value.id;
  const token = modalToken;
  const version = accountVersion;
  try {
    await api.call('setBookmark', { id: details.value.id, listId: selectedList.value, added });
    if (version !== accountVersion) return;
    forgetBookmarks(); listsAt = 0;
    if (route.value.name === 'bookmarks') void loadCards(false, beginRequest());
    if (added) confirmedBookmarks.add(detailId); else { confirmedBookmarks.delete(detailId); bookmarksComplete.value = false; }
    if (details.value?.id === detailId) detailBookmarked.value = added ? true : undefined;
    if (token === modalToken) await closeModal();
  }
  catch (error) { if (version !== accountVersion) return; if (token === modalToken) modalError.value = message(error); }
  finally { if (version === accountVersion) modalBusy.value = false; }
}
async function logout() {
  modalBusy.value = true; modalError.value = '';
  try {
    await saves?.idle();
    if (saves?.pending().length) { modalError.value = t('There is unsaved progress. Save it again or delete the queue in the notification before signing out.'); return; }
    if (retryTimer) clearTimeout(retryTimer);
    const result = await api.call('logout', {}); username.value = ''; password.value = '';
    // Without a connection there is no Home to go to, so it connects again, now as a guest.
    if (bootstrapError.value) { modalToken++; modal.value = null; await initialize(); return; }
    await applyStatus(result);
    await nextTick(); focusFirst(document.querySelector('.login-form') || document);
  } catch (error) { modalError.value = message(error); }
  finally { modalBusy.value = false; }
}
function discardSaves() { recovered.value = false; saves?.clear(); void closeModal(); }
function back() {
  if (modal.value) { void closeModal(); return; }
  if (initializing.value || bootstrapError.value) { platformBack(); return; }
  if (trailerOpen.value) { void closeTrailer(); return; }
  if (playerOpen.value) { playerRef.value?.requestBack(); return; }
  const previous = history.pop();
  if (previous) { void navigate(previous, false); return; }
  if (route.value.name !== 'home' && !status.value?.signInRequired) { void navigate({ name: 'home', title: 'Home' }, false); return; }
  if (!platformBack()) document.querySelector<HTMLElement>('[data-nav-id="nav-home"]')?.focus();
}
function refreshHomeOnVisible() {
  if (document.hidden || !status.value?.account || route.value.name !== 'home' || playerOpen.value || modal.value || trailerOpen.value) return;
  for (const shelf of shelves) if (isAccountShelf(shelf.id) && !shelfFresh(shelf)) void loadShelf(shelf);
}
onMounted(() => {
  for (const event of ['keydown', 'pointerdown', 'wheel']) document.addEventListener(event, recordInput, { capture: true, passive: true });
  removeNavigation = installNavigation(back); document.addEventListener('visibilitychange', refreshHomeOnVisible); void initialize();
  if (api.mode === 'device' && preferences.checkUpdates) void checkDaily();
});
onBeforeUnmount(() => {
  api.onAuthRequired = undefined;
  for (const event of ['keydown', 'pointerdown', 'wheel']) document.removeEventListener(event, recordInput, true);
  removeNavigation?.(); document.removeEventListener('visibilitychange', refreshHomeOnVisible); screenController.abort(); sourceController.abort(); trailerController.abort(); if (searchTimer) clearTimeout(searchTimer); if (retryTimer) clearTimeout(retryTimer);
});
</script>
<template>
  <div v-if="api.mode === 'fixture'" class="fixture-banner" role="status">{{ t('TEST MODE · demo data · no real account is used') }}</div>
  <SkeletonView v-if="initializing" kind="boot" />
  <main v-else-if="bootstrapError" class="boot-screen" data-focus-scope><div class="boot-content"><img class="boot-mark" :src="iconUrl" alt="" width="130" height="130" /><h1>{{ t('No connection') }}</h1><p role="alert">{{ bootstrapError }}</p><button class="primary" data-autofocus @click="initialize()">{{ t('Try connecting again') }}</button><TvSelect class="boot-mirror" :label="t('Mirror')" :model-value="mirror" :options="mirrors" @change="changeMirror(String($event))" /><button class="quiet" type="button" data-nav-id="language-toggle" @click="setLanguage(otherLanguage.value); initialize()">{{ otherLanguage.label }}</button><button class="quiet" type="button" data-nav-id="boot-logout" @click="openModal('logout')">{{ t('Sign out of your account') }}</button></div></main>
  <div v-else class="app-shell" :style="{ '--cards': preferences.cards }" :inert="playerOpen || trailerOpen || modal !== null || undefined">
    <AmbientBackdrop :src="ambientSrc" :strong="route.name === 'details'" />
    <aside class="sidebar" :class="{ resting: sidebarResting }" @click="sidebarResting = true" @pointerleave="sidebarResting = false"><div class="wordmark"><span class="brand-mark">r</span><span class="wordmark-text">rezka<span class="brand-light">client</span></span></div><nav :aria-label="t('Main menu')">
      <button data-nav-id="nav-home" :class="{ active: route.name === 'home' }" @click="navigate({ name: 'home', title: 'Home' })"><AppIcon name="home" /><span class="nav-text">{{ t('Home') }}</span></button>
      <button data-nav-id="nav-search" :class="{ active: route.name === 'search' }" @click="navigate({ name: 'search', title: 'Search' })"><AppIcon name="search" /><span class="nav-text">{{ t('Search') }}</span></button>
      <button v-if="status?.account" data-nav-id="nav-bookmarks" :class="{ active: route.name === 'bookmarks' }" @click="navigate({ name: 'bookmarks', title: 'My bookmarks' })"><AppIcon name="bookmark" /><span class="nav-text">{{ t('Bookmarks') }}</span></button>
      <button data-nav-id="nav-updates" :class="{ active: route.name === 'updates' }" @click="navigate({ name: 'updates', title: 'New episodes' })"><AppIcon name="calendar" /><span class="nav-text">{{ t('New episodes') }}</span></button>
      <span class="nav-label">{{ t('CATALOG') }}</span>
      <button v-for="category in categories" :key="category.id" :data-nav-id="`nav-${category.id}`" :class="{ active: route.category === category.id }" @click="navigate({ name: 'catalog', title: category.label, category: category.id })"><AppIcon :name="category.icon" /><span class="nav-text">{{ t(category.label) }}</span></button>
      <button data-nav-id="nav-collections" :class="{ active: route.name === 'collections' || !!route.collection }" @click="navigate({ name: 'collections', title: 'Collections' })"><AppIcon name="collections" /><span class="nav-text">{{ t('Collections') }}</span></button>
      <button data-nav-id="nav-settings" :class="{ active: route.name === 'settings' }" @click="navigate({ name: 'settings', title: 'Settings' })"><AppIcon name="settings" /><span class="nav-text">{{ t('Settings') }}</span><span v-if="newVersion" class="nav-badge" :aria-label="t('Version {version} is available', { version: newVersion })">{{ newVersion }}</span></button>
    </nav><div class="sidebar-footer"><ClockText v-if="preferences.clock" /><div class="sidebar-account" role="group" :aria-label="status?.account ? t('Account profile: {name}', { name: status.account.name }) : t('Guest profile')">
      <button class="profile-entry" data-nav-id="nav-profile" :class="{ active: route.name === 'profile' }" :aria-label="status?.account ? t('Account profile: {name}', { name: accountName }) : t('Profile, sign in')" @click="navigate({ name: 'profile', title: 'Profile' })"><span class="avatar" aria-hidden="true">{{ status?.account ? accountName.slice(0, 1).toUpperCase() : '○' }}</span><span class="profile-summary"><strong>{{ t('Profile') }}</strong><small>{{ status?.account ? accountName : t('Sign in to your account') }}</small></span></button>
      <button v-if="status?.account && sync.status === 'failed'" class="save-retry-icon" :aria-label="t('Check saved progress')" :title="t('Check saved progress')" @click="openModal('unsent')"><AppIcon name="refresh" /></button><button v-else-if="status?.account && episodeSyncError" class="save-retry-icon" :aria-label="t('Sync the episode again')" :title="t('Sync the episode again')" :disabled="sync.count > 0" @click="retryEpisodeSync"><AppIcon name="refresh" /></button>
    </div></div></aside>
    <main ref="scroller" class="content-area" @focusin="followFocus" :class="{ 'collections-screen': route.name === 'collections' }" @scroll.passive="maybeLoadMore"><header v-if="route.name !== 'home' && route.name !== 'details' && route.name !== 'person'" class="page-header"><h1>{{ route.collection ? siteText(route.title) : t(route.title) }}</h1></header><h1 v-else-if="route.name === 'home'" class="sr-only">{{ t('What shall we watch today?') }}</h1>
      <div v-if="visibleWarnings.length" class="warning-strip" role="status">{{ visibleWarnings.join(' · ') }}</div>
      <div v-if="watchedPending.size || watchedNote || watchedError" class="sync-notice" :class="{ failed: !!watchedError }" role="status"><span>{{ watchedError || (watchedPending.size ? t('Updating watched marks…') : watchedNote) }}</span><button v-if="watchedError" @click="retryWatched">{{ t('Retry marks') }}</button><button v-else-if="!watchedPending.size" @click="watchedNote = ''" :aria-label="t('Close the watched episodes notification')">×</button></div>
      <template v-if="route.name === 'home'"><section v-for="shelf in visibleShelves" :key="shelf.id" class="shelf"><div class="section-heading"><div><h2>{{ t(shelf.title) }}</h2><p>{{ t(shelf.subtitle) }}</p></div><button class="quiet see-all" :disabled="!shelf.items.length" type="button" :data-nav-id="`all-${shelf.id}`" :aria-label="t('See all: {name}', { name: t(shelf.title) })" @click="seeAll(shelf)">{{ t('See all') }}</button></div><SkeletonView v-if="shelf.loading && !shelf.items.length" kind="shelves" /><div v-if="shelf.error" class="empty-state compact" role="alert"><p>{{ shelf.error }}</p><button @click="loadShelf(shelf)">{{ t('Retry') }}</button></div><div v-else-if="!shelf.loading && !shelf.items.length" class="empty-state compact"><span aria-hidden="true">{{ shelf.id === 'continue' ? '▷' : '＋' }}</span><div><h3>{{ t(shelf.id === 'continue' ? 'Your history starts with the first film' : shelf.id === 'bookmarks' ? 'Your future favourites' : 'Nothing here yet') }}</h3><p>{{ t(shelf.id === 'continue' ? 'Items from your account will appear here.' : shelf.id === 'bookmarks' ? 'Add films and series to your lists from their pages.' : 'Try refreshing this section a little later.') }}</p></div></div><div v-if="shelf.items.length" class="poster-row"><PosterCard v-for="item in shelf.items" :key="item.id" :item="item" :context="shelf.id" @select="openContent" /></div></section></template>
      <template v-else-if="route.name === 'search' || route.name === 'catalog' || route.name === 'collections' || route.name === 'bookmarks' || route.name === 'continue'">
        <template v-if="route.name === 'search'"><form class="search-form" @submit.prevent="search(true)"><label class="sr-only" for="search-query">{{ t('Film or series title') }}</label><input id="search-query" v-model="query" name="query" data-nav-id="search-input" data-autofocus :placeholder="t('Film or series title…')" type="search" autocomplete="off" @input="scheduleSuggestions" @keydown="navigateSearchInput" /><button class="primary" data-nav-id="search-submit" type="submit" @keydown.left="focusSearchElement($event, '#search-query')" @keydown.down="focusSearchElement($event, belowSearch)">{{ t('Find') }}</button></form>
          <section v-if="suggestions.length" class="search-suggestions" role="region" :aria-label="t('Suggestions')"><button v-for="(item, index) in suggestions" :key="item.id" class="search-suggestion" :data-nav-id="`suggest-${item.id}`" type="button" @click="openSuggestion(item)" @keydown.up="index === 0 && focusSearchElement($event, '[data-nav-id=search-submit]')"><span class="search-suggestion-title">{{ siteTitle(item) }}</span><span class="search-suggestion-meta">{{ [facets.category.of(item) && facets.category.name(facets.category.of(item)), item.originalTitle !== siteTitle(item) && item.originalTitle, siteMeta(item.meta)].filter(Boolean).join(' · ') }}</span><span v-if="item.rating" class="search-suggestion-rating">{{ item.rating }}</span></button></section>
          <section v-if="searchHistory.length && !suggestions.length" class="search-history" role="region" :aria-label="t('Recent searches')"><div class="search-history-heading"><span>{{ t('Recent searches') }}</span><button class="quiet" data-nav-id="search-clear" type="button" @click="clearSearchHistory" @keydown.up="focusSearchElement($event, '[data-nav-id=search-submit]')" @keydown.left="focusSearchElement($event, '.search-history-query:last-child')" @keydown.down="focusSearchElement($event, belowHistory)">{{ t('Clear') }}</button></div><div class="search-history-items"><button v-for="item in searchHistory" :key="item" class="search-history-query" type="button" @click="repeatSearch(item)" @keydown="navigateSearchHistory">{{ item }}</button></div></section>
          <div v-if="searchFacets.length" class="bookmarks-toolbar catalog-toolbar search-filters" @keydown.up="leaveSearchFilters"><TvSelect v-for="facet in searchFacets" :key="facet.name" :label="facet.label" :model-value="searchFilters[facet.name]" :options="facet.options" @change="filterSearch(facet.name, String($event))" /></div></template>
        <div v-if="route.name === 'bookmarks'" class="bookmarks-toolbar bookmarks-lists"><TvSelect :label="t('Account list')" :model-value="selectedList" :options="[{ value: '', label: t('All bookmarks') }, ...lists.map(list => ({ value: list.id, label: `${list.name}${list.count === undefined ? '' : ` (${list.count})`}` }))]" @update:model-value="selectedList = String($event)" @change="loadCards(false, beginRequest())" /><button type="button" data-nav-id="list-new" @click="editList('list-new')">{{ t('New list') }}</button><template v-if="currentList"><button type="button" data-nav-id="list-rename" @click="editList('list-rename')">{{ t('Rename') }}</button><button type="button" data-nav-id="list-delete" @click="editList('list-delete')">{{ t('Delete list') }}</button></template><p v-if="listsError" class="error-text" role="alert">{{ listsError }}</p></div>
        <div v-if="route.name === 'catalog'" class="bookmarks-toolbar catalog-toolbar"><TvSelect v-if="route.category" :label="t('Genre')" :model-value="route.genre || ''" :options="catalogGenres" @change="filterCatalog({ genre: String($event) })" /><TvSelect :label="t('Sort by')" :model-value="route.sort || 'new'" :options="catalogSorts" @change="filterCatalog({ sort: $event as CatalogSort })" /><TvSelect v-if="route.sort === 'best'" :label="t('Year')" :model-value="route.year || 0" :options="catalogYears" @change="filterCatalog({ year: Number($event) || undefined })" /></div>
        <p v-if="cards.length >= maxCards" class="muted">{{ t('Showing the first {n} items.', { n: maxCards }) }}</p>
        <SkeletonView v-if="loading && !cards.length" kind="grid" :count="preferences.cards * 2" /><div v-if="screenError && !cards.length" class="error-box" role="alert"><p>{{ screenError }}</p><button @click="retryCards">{{ t('Retry') }}</button></div><p v-if="!shownCards.length && !loading && !screenError && (route.name !== 'search' || searchedQuery)" class="empty-message" role="status">{{ t('Nothing found') }}</p><div class="poster-grid" :aria-busy="loading"><PosterCard v-for="item in shownCards" :key="item.id" :item="item" :context="route.name" @select="openContent" /></div><SkeletonView v-if="loading && cards.length" kind="grid" :count="preferences.cards" /><div v-if="screenError && cards.length" class="pagination-error" role="alert"><span>{{ screenError }}</span><button @click="retryCards">{{ t('Retry') }}</button></div><button v-if="filtering && hasMore && !screenError" class="quiet search-more" data-nav-id="search-more" type="button" @click="loadCards(true)">{{ t('Look through more results') }}</button><div v-if="stoppedEarly && !loading && !screenError" class="list-more"><p class="muted">{{ t('The last pages had only titles that are hidden here.') }}</p><button class="quiet search-more" data-nav-id="list-further" type="button" @click="lookFurther">{{ t('Look further') }}</button></div><p v-else-if="listEnded && !(filtering && hasMore)" class="list-end" role="status">{{ t('End of the list') }}</p><span v-if="loading" class="sr-only" role="status">{{ t(cards.length ? 'Loading more…' : 'Loading results…') }}</span>
      </template>
      <template v-else-if="route.name === 'updates'">
        <div v-if="status?.account" class="bookmarks-toolbar"><TvSelect :label="t('Show')" :model-value="updatesScope" :options="[{ value: 'mine', label: t('My series') }, { value: 'all', label: t('All series') }]" @change="updatesScope = $event as 'mine' | 'all'" /></div>
        <SkeletonView v-if="loading && !updates" kind="list" /><span v-if="loading" class="sr-only" role="status">{{ t('Loading results…') }}</span>
        <div v-if="screenError" class="error-box" role="alert"><p>{{ screenError }}</p><button @click="retryUpdates">{{ t('Retry') }}</button></div>
        <template v-if="updates">
          <p v-if="!shownUpdates.length" class="empty-message" role="status">{{ t(status?.account && updatesScope === 'mine' ? 'No new episodes of your series in the last week. Your series are those in your bookmarks and in Continue watching.' : 'Nothing here yet') }}</p>
          <p v-if="updatesPartial && status?.account && updatesScope === 'mine'" class="muted">{{ t('You have many bookmarks, so only the first ones were checked.') }}</p>
          <section v-for="day in updateDays" :key="day.date" class="update-day" :aria-label="day.label"><h2>{{ day.label }}</h2><div class="update-list"><button v-for="item in day.items" :key="`${item.id}-${item.season}-${item.episode}`" class="update-row" type="button" :data-nav-id="`update-${item.date}-${item.id}-${item.season}-${item.episode}`" @click="openUpdate(item)"><span class="update-title"><AppIcon v-if="item.mine && updatesScope === 'all'" name="bookmark" />{{ siteTitle(item) }}</span><span class="update-episode">{{ t('Season {season} · Episode {episode}', { season: item.season, episode: item.lastEpisode ? `${item.episode}–${item.lastEpisode}` : item.episode }) }}</span><span class="update-voices">{{ item.voices.map(siteText).join(', ') }}</span></button></div></section>
        </template>
      </template>
      <template v-else-if="route.name === 'details'">
        <SkeletonView v-if="loading && !details" kind="details" />
        <div v-if="screenError" class="error-box" role="alert"><p>{{ screenError }}</p><button @click="loadDetails(beginRequest())">{{ t('Retry') }}</button></div>
        <article v-if="details" class="title-detail" :aria-busy="loading">
          <div class="detail-hero">
            <div class="detail-artwork"><img v-if="sitePoster(details)" :key="sitePoster(details)" :src="sitePoster(details)" :alt="siteTitle(details)" width="360" height="540" @error="detailPosterFailed" /><span class="detail-artwork-fallback" aria-hidden="true">{{ siteTitle(details).slice(0, 1) }}</span><span v-if="details.rating?.trim() && !detailRatings.length" class="detail-rating">{{ details.rating }}</span></div>
            <div class="detail-info">
              <div class="detail-heading">
                <div class="detail-title"><h1>{{ siteTitle(details) }}</h1><p v-if="details.originalTitle?.trim() && details.originalTitle.trim() !== siteTitle(details)" class="detail-original-title">{{ details.originalTitle }}</p></div>
                <ul v-if="detailRatings.length" class="detail-ratings" :aria-label="t('Ratings')"><li v-for="rating in detailRatings" :key="rating.source"><span>{{ siteText(rating.source) }}</span><strong>{{ rating.score }}</strong><small v-if="rating.votes?.trim()">{{ t('Votes: {n}', { n: rating.votes }) }}</small></li></ul>
              </div>
              <dl v-if="detailFacts.length" class="detail-facts"><div v-for="fact in detailFacts" :key="fact.label"><dt>{{ fact.label }}</dt><dd>{{ fact.value }}</dd></div></dl>
              <ul v-if="details.rankings?.length" class="detail-rankings" :aria-label="t('List rankings')"><li v-for="ranking in details.rankings" :key="`${ranking.name}:${ranking.place || ''}`"><strong v-if="ranking.place">№ {{ ranking.place }}</strong><span>{{ siteText(ranking.name) }}</span></li></ul>
              <div class="detail-synopsis"><p :class="{ expanded: descriptionExpanded }">{{ siteText(details.description) || t('The source did not provide a description.') }}</p><button v-if="details.description.length > 280" class="quiet" :aria-expanded="descriptionExpanded" @click="descriptionExpanded = !descriptionExpanded">{{ t(descriptionExpanded ? 'Collapse description' : 'Full description') }}</button></div>
              <ul v-if="detailGenres.length" class="detail-genres" :aria-label="t('Genres')"><li v-for="genre in detailGenres" :key="genre">{{ siteText(genre) }}</li></ul>
              <div class="detail-actions">
                <button class="primary" data-nav-id="detail-play" data-autofocus :disabled="loading || playStarting || !selectionKey" @click="play" @keydown.down="focusVoiceover"><AppIcon name="play" />{{ playStarting ? t('Preparing video') : chosenEpisode ? t('Watch · episode {n}', { n: chosenEpisode.episode }) : t('Watch') }}</button>
                <button v-if="status?.account" data-nav-id="detail-bookmark" :class="{ bookmarked: detailBookmarked === true }" :aria-pressed="detailBookmarked === undefined ? undefined : detailBookmarked" @click="openModal('bookmark')"><AppIcon name="bookmark" />{{ t(detailBookmarked === true ? 'Bookmarked' : detailBookmarked === false ? 'Add bookmark' : 'Bookmarks') }}</button>
                <button v-if="details.trailerAvailable" data-nav-id="detail-trailer" :disabled="trailerLoading || playStarting" @click="openTrailer"><AppIcon name="play" />{{ t('Trailer') }}</button>
              </div>
              <div class="detail-selectors">
                <TvSelect :label="t('Voiceover')" :model-value="translator" :disabled="loading || playStarting || !details.translators.length" :options="details.translators.map(item => ({ value: item.id, label: item.name === 'Default voiceover' ? t(item.name) : siteText(item.name) }))" @update:model-value="translator = String($event)" @change="changeTranslator" @keydown.up="focusWatch" />
              </div>
              <div v-if="sourceError" class="detail-source-error" role="alert"><p>{{ sourceError }}</p><button @click="play">{{ t('Retry loading the video') }}</button></div>
              <p v-if="details.type === 'series' && !episodes.length && !loading" class="muted">{{ t('No episodes are available with this voiceover.') }}</p>
            </div>
          </div>
          <section v-if="details.type === 'series' && seasons.length" class="detail-episodes" :aria-label="t('Choose an episode')">
            <div class="detail-episodes-heading"><h2>{{ t('Episodes') }}</h2><TvSelect :label="t('Season')" :model-value="selectedSeason" :disabled="loading || playStarting" :options="seasons.map(item => ({ value: item, label: t('Season {n}', { n: item }) }))" @update:model-value="selectedSeason = Number($event)" @change="changeSeason" /><span class="detail-episode-count">{{ episodes.length }}</span></div>
            <div class="episode-grid"><button v-for="item in episodes" :key="item.episode" :data-nav-id="`episode-${item.season}-${item.episode}`" :class="{ selected: selectedEpisode === item.episode }" :aria-label="t(item.watched ? 'Episode {n}, watched' : 'Episode {n}', { n: item.episode })" :aria-pressed="selectedEpisode === item.episode" :disabled="loading || playStarting" @click="selectedEpisode = item.episode" @keydown.down="leaveEpisodes"><span class="episode-number">{{ String(item.episode).padStart(2, '0') }}</span><span class="episode-name">{{ siteText(item.title) || t('Episode {n}', { n: item.episode }) }}</span><span v-if="item.watched" class="episode-watched">{{ t('Watched') }}</span></button></div>
          </section>
          <section v-if="details.type === 'series' && orderedScheduleEpisodes.length" class="detail-schedule" role="region" :aria-label="t('Release schedule')">
            <div class="detail-extra-heading"><div><p class="eyebrow">{{ t('HDREZKA SCHEDULE') }}</p><h2>{{ t('Release schedule') }}</h2></div><TvSelect v-if="scheduleSeasons.length > 1" :label="t('Schedule season')" :model-value="selectedScheduleSeason || scheduleSeasons[0] || 1" :options="scheduleSeasons.map(item => ({ value: item, label: t('Season {n}', { n: item }) }))" @update:model-value="changeScheduleSeason" /></div>
            <div class="schedule-list" role="table" :aria-label="t('Episodes and release dates')"><div v-for="item in visibleScheduleEpisodes" :key="`${item.season}:${item.episode}`" class="schedule-row" :class="{ current: item.current, upcoming: item.state === 'upcoming' }" role="row"><span class="schedule-number" role="cell"><b>{{ String(item.episode).padStart(2, '0') }}</b><small>{{ t('Season {n}', { n: item.season }) }}</small></span><span class="schedule-title" role="cell"><strong>{{ siteText(item.title) || t('Episode {n}', { n: item.episode }) }}</strong><small v-if="item.originalTitle && item.originalTitle !== siteText(item.title)">{{ item.originalTitle }}</small></span><span class="schedule-date" role="cell">{{ siteText(item.airDate) || t('Date to be confirmed') }}</span><span class="schedule-state" :class="item.state" role="cell">{{ item.state === 'aired' ? t('Released') : siteText(item.relative) || t('Upcoming') }}</span></div></div>
            <button v-if="orderedScheduleEpisodes.length > 3" class="quiet schedule-toggle" type="button" :aria-expanded="scheduleExpanded" @click="scheduleExpanded = !scheduleExpanded">{{ t(scheduleExpanded ? 'Collapse' : 'Expand') }}</button>
          </section>
          <section v-if="details.parts?.length" class="shelf detail-parts" role="region" :aria-label="siteText(details.franchiseTitle) || t('All parts')">
            <div class="section-heading"><h2>{{ siteText(details.franchiseTitle) || t('All parts') }}</h2></div>
            <div class="franchise-list" role="list"><button v-for="item in visibleFranchiseParts" :key="`${item.id}:${item.order}`" class="franchise-row" :class="{ current: item.current }" :data-nav-id="item.current ? undefined : `part-${item.id}`" :disabled="item.current" :aria-label="`${item.order}. ${siteTitle(item)}, ${partYear(item)}${item.rating ? `, ${t('Kinopoisk')} ${item.rating}` : ''}${item.current ? t(', current part') : ''}`" @click="openContent(item)"><span class="part-order">{{ String(item.order).padStart(2, '0') }}</span><span class="part-copy"><strong class="franchise-title">{{ siteTitle(item) }}</strong><small>{{ partYear(item) }}</small></span><span class="franchise-rating"><span v-if="item.rating" class="franchise-rating-main">{{ t('Kinopoisk') }} <strong>{{ item.rating }}</strong></span></span><span v-if="item.current" class="part-current">{{ t('Now') }}</span></button></div>
            <button v-if="details.parts.length > 3" class="quiet franchise-toggle" type="button" :aria-expanded="partsExpanded" @click="toggleFranchiseParts">{{ t(partsExpanded ? 'Collapse' : 'Expand') }}</button>
          </section>
          <section v-if="detailPeople.length" class="shelf detail-people" role="region" :aria-label="t('Cast')"><div class="section-heading"><h2>{{ t('Cast') }}</h2></div><div class="poster-row people-row"><button v-for="item in detailPeople" :key="item.id" class="poster-card person-card" :data-nav-id="`person-${item.id}`" :aria-label="item.name" @click="openPerson(item)"><span class="poster-image"><img v-if="item.photo" :src="item.photo" alt="" width="300" height="450" loading="lazy" decoding="async" @error="($event.target as HTMLImageElement).style.display = 'none'" /><span class="poster-fallback" aria-hidden="true">{{ item.name.slice(0, 1) }}</span></span><span class="poster-title">{{ item.name }}</span><span class="poster-meta">{{ item.role }}</span></button></div></section>
          <CommentsSection :id="details.id" :key="details.url" :url="details.url" :count="details.comments" />
        </article>
      </template>
      <template v-else-if="route.name === 'person'">
        <SkeletonView v-if="loading && !person" kind="details" />
        <div v-if="screenError" class="error-box" role="alert"><p>{{ screenError }}</p><button @click="loadPerson(beginRequest())">{{ t('Retry') }}</button></div>
        <article v-if="person" class="person-detail" :aria-busy="loading">
          <div class="person-hero"><div class="person-photo"><img v-if="person.photo" :src="person.photo" :alt="personName" width="360" height="480" @error="($event.target as HTMLImageElement).style.display = 'none'" /><span aria-hidden="true">{{ personName.slice(0, 1) }}</span></div><div class="person-info"><p class="eyebrow">{{ t('FILMOGRAPHY') }}</p><h1>{{ personName }}</h1><p v-if="person.originalName && person.originalName !== personName" class="detail-original-title">{{ person.originalName }}</p><dl v-if="person.facts?.length" class="person-facts"><div v-for="fact in person.facts" :key="fact.label"><dt>{{ siteText(fact.label) }}</dt><dd>{{ siteText(fact.value) }}</dd></div></dl></div></div>
          <section v-for="career in person.careers" :key="career.role" class="shelf person-career" role="region" :aria-label="siteText(career.role)"><div class="section-heading"><h2>{{ siteText(career.role) }}</h2><span v-if="career.summary" class="career-summary">{{ siteText(career.summary) }}</span></div><div class="poster-grid"><PosterCard v-for="item in career.items" :key="item.id" :item="item" :context="`career-${person.id}-${career.role}`" @select="openContent" /></div></section>
        </article>
      </template>
      <SettingsScreen v-else-if="route.name === 'settings'" :preferences="preferences" :mirror="mirror" :mirrors="mirrors" :error="accountError" @preferences="updatePreferences" @mirror="changeMirror" @retry="initialize()" />
      <template v-else-if="route.name === 'profile'">
        <SkeletonView v-if="status?.account && accountLoading" kind="profile" />
        <section v-else-if="status?.account" class="profile-panel" :aria-label="t('HDRezka profile')">
          <span class="profile-avatar" aria-hidden="true">{{ accountName.slice(0, 1).toUpperCase() }}</span>
          <div class="profile-copy"><p class="profile-label">{{ t('HDRezka profile') }}</p><h2>{{ accountName }}</h2><p class="account-tier">{{ status.account.premium === true ? 'Premium' : t(status.account.premium === false ? 'HDRezka account' : 'Account') }}<span v-if="status.account.premium && status.account.premiumDays !== undefined"> · {{ t('Days: {n}', { n: status.account.premiumDays }) }}</span></p></div>
          <p v-if="accountError" class="error-text" role="alert">{{ accountError }}</p>
          <button class="profile-logout" @click="openModal('logout')">{{ t('Sign out of your account') }}</button>
        </section>
        <section v-else class="login-panel guest-profile"><p class="eyebrow">{{ t('WELCOME') }}</p><h2>{{ t('Account sign-in') }}</h2><p class="muted">{{ status?.signInRequired ? t('This mirror opens only after you sign in. Use the email of your HDRezka account.') : t('Use your existing HDRezka account.') }}</p><p v-if="accountError" class="error-box" role="alert">{{ accountError }}</p>
          <form class="login-form" @submit.prevent="login"><label>{{ t('Username or email') }}<input v-model="username" autocomplete="username" :placeholder="t('Your username')" autocapitalize="none" spellcheck="false" data-autofocus :disabled="loginBusy" /></label><label>{{ t('Password') }}<input v-model="password" type="password" autocomplete="current-password" :placeholder="t('Account password')" :disabled="loginBusy" /></label><button class="primary full-width" type="submit" :disabled="loginBusy || !username.trim() || !password">{{ t(loginBusy ? 'Checking your account…' : 'Sign in') }}</button></form>
          <button v-if="status?.signInRequired" class="quiet" type="button" data-nav-id="profile-mirror" @click="navigate({ name: 'settings', title: 'Settings' })">{{ t('Use another mirror') }}</button><p class="fine-print">{{ t('Your password is used to sign in and is not saved by the app.') }}</p>
        </section>
      </template>
    </main>
  </div>
  <div v-if="trailerOpen" class="modal-backdrop trailer-backdrop" data-focus-scope><section class="trailer-dialog" role="dialog" aria-modal="true" :aria-label="t('Trailer · {title}', { title: details ? siteTitle(details) : route.title })"><header><div><p class="eyebrow">{{ t('TRAILER') }}</p><h2>{{ t('Trailer · {title}', { title: details ? siteTitle(details) : route.title }) }}</h2></div><button data-autofocus data-nav-id="trailer-close" type="button" :aria-label="t('Close trailer')" @click="closeTrailer"><AppIcon name="close" /></button></header><div class="trailer-frame"><iframe v-if="trailerUrl && trailerStarted" :src="trailerUrl" :title="t('Trailer · {title}', { title: details ? siteTitle(details) : route.title })" tabindex="-1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen /><div v-else-if="trailerUrl" class="trailer-ready"><button data-nav-id="trailer-start" class="primary" type="button" @click="startTrailer"><AppIcon name="play" />{{ t('Play trailer') }}</button></div><div v-else-if="trailerLoading" class="trailer-loading" role="status"><span class="skeleton-block" /><p>{{ t('Loading trailer') }}</p></div><div v-else class="trailer-error" role="alert"><p>{{ trailerError || t('The trailer is unavailable right now.') }}</p></div></div></section></div>
  <div v-if="modal" class="modal-backdrop" data-focus-scope><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title"><template v-if="modal === 'bookmark'"><p class="eyebrow">{{ t('ACCOUNT LISTS') }}</p><h2 id="modal-title">{{ t('My bookmarks') }}</h2><TvSelect :label="t('Choose a list')" :model-value="selectedList" :disabled="modalBusy" :options="lists.map(list => ({ value: list.id, label: list.name }))" @update:model-value="selectedList = String($event)" /><p v-if="listsError" class="error-text">{{ listsError }}</p><p v-if="!lists.length && !listsError" class="muted">{{ t('You have no bookmark lists yet. Create one to add titles to it.') }}</p><div class="actions"><button class="primary" :disabled="modalBusy || !selectedList" @click="setBookmark(true)">{{ t('Add') }}</button><button :disabled="modalBusy || !selectedList" @click="setBookmark(false)">{{ t('Remove from list') }}</button><button :disabled="modalBusy" @click="switchModal('list-new')">{{ t('New list') }}</button><button :disabled="modalBusy" @click="closeModal">{{ t('Close') }}</button></div></template><template v-else-if="modal === 'list-new' || modal === 'list-rename'"><h2 id="modal-title">{{ t(modal === 'list-new' ? 'New list' : 'Rename the list') }}</h2><form class="list-form" @submit.prevent="saveList"><label>{{ t('List name') }}<input v-model="listName" data-autofocus maxlength="60" autocomplete="off" :disabled="modalBusy" /></label><div class="actions"><button class="primary" type="submit" :disabled="modalBusy || !listName.trim()">{{ t(modal === 'list-new' ? 'Create' : 'Save') }}</button><button type="button" :disabled="modalBusy" @click="newListForTitle ? switchModal('bookmark') : closeModal()">{{ t('Cancel') }}</button></div></form></template><template v-else-if="modal === 'list-delete'"><h2 id="modal-title">{{ t('Delete the list “{name}”?', { name: currentList?.name || '' }) }}</h2><p class="muted">{{ currentList?.count ? t('The list and its bookmarks ({n}) will be deleted from your HDRezka account. This cannot be undone.', { n: currentList.count }) : t('The list will be deleted from your HDRezka account. This cannot be undone.') }}</p><div class="actions"><button class="primary" :disabled="modalBusy" @click="closeModal">{{ t('Keep the list') }}</button><button :disabled="modalBusy" @click="saveList">{{ t('Delete list') }}</button></div></template><template v-else-if="modal === 'logout'"><h2 id="modal-title">{{ t('Sign out of your account?') }}</h2><p class="muted">{{ t('Your bookmarks and watch history will be available after you sign in again.') }}</p><div class="actions"><button class="primary" :disabled="modalBusy" @click="closeModal">{{ t('Stay') }}</button><button :disabled="modalBusy" @click="logout">{{ t('Sign out') }}</button></div></template><template v-else><p class="eyebrow">{{ t('UNSAVED PROGRESS') }}</p><h2 id="modal-title">{{ t('Choose the current position') }}</h2><p>{{ t('Items left on this device: {n}. They have not been written to local storage yet.', { n: sync.count }) }}</p><p class="muted">{{ t('Sending again also updates the selected episode on HDRezka. If you have since watched on another device, keep its newer episode and delete this queue.') }}</p><p v-if="sync.error" class="error-text">{{ sync.error }}</p><div class="actions"><button class="primary" @click="retrySaves(); closeModal()">{{ t('Save again') }}</button><button @click="discardSaves">{{ t('Delete the queue only') }}</button><button @click="closeModal">{{ t('Decide later') }}</button></div></template><p v-if="modalError" class="error-text" role="alert">{{ modalError }}</p><p v-if="modalBusy" role="status">{{ t('Working…') }}</p></section></div>
  <VideoPlayer v-if="playerOpen && details" ref="playerRef" :details="details" :translator-id="translator" :episode="chosenEpisode" :prepared-source="playbackSource" :start-at="startAt" :preferences="preferences" :sync-status="sync.status" :sync-error="sync.error" :episode-sync-error="episodeSyncError" :episode-retry-blocked="sync.count > 0" :pending-positions="pendingPositions" :progress-supported="!!status?.account && status.capabilities.progress === true" :watched-supported="!!status?.account && status.capabilities.watched === true" :watched-busy="watchedPending.size > 0" :watched-error="watchedError" :watched-note="watchedNote" @close="closePlayer" @position="rememberPlaying" @selection="updatePlaybackSelection" @save="saveProgress" @preferences="updatePreferences" @retry-save="retrySaves" @retry-episode-sync="retryEpisodeSync" @watched="setEpisodeWatched" @retry-watched="retryWatched" />
</template>
