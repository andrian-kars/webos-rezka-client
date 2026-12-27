export interface Account {
  id: string;
  name: string;
  premium: boolean | null;
  premiumDays?: number;
}
export interface Status {
  account: Account | null;
  mirror: string;
  signInRequired?: boolean;
  capabilities: { progress: boolean; watched: boolean; episodeSync?: boolean };
  warnings?: string[];
}
export interface Content {
  id: string;
  url: string;
  title: string;
  poster?: string;
  meta?: string;
  type: 'movie' | 'series' | 'collection';
  rating?: string;
  status?: string;
  count?: number;
  originalTitle?: string;
  imdb?: string;
}
export type CatalogSort = 'new' | 'popular' | 'watching' | 'soon' | 'best';
export interface Page<T = Content> {
  items: T[];
  page: number;
  hasMore: boolean;
}
/** `language` is known only for Ukrainian voiceovers, which the site marks with a flag, and for the original. */
export interface Translator {
  id: string;
  name: string;
  language?: 'uk' | 'original';
}
export interface Episode {
  season: number;
  episode: number;
  title?: string;
  watched?: boolean;
}
export interface Rating {
  source: 'IMDb' | 'Кинопоиск' | 'World Art' | 'HDRezka';
  score: string;
  votes?: string;
}
export interface PersonSummary {
  id: string;
  name: string;
  url: string;
  photo?: string;
}
export interface ScheduleEpisode {
  season: number;
  episode: number;
  title?: string;
  originalTitle?: string;
  airDate?: string;
  relative?: string;
  state: 'aired' | 'upcoming';
  current?: boolean;
  watched?: boolean;
}
export interface FranchisePart extends Content {
  order: number;
  current?: boolean;
  year?: string;
}
export interface Ranking {
  name: string;
  place?: number;
  url?: string;
}
export interface FilmographyGroup {
  role: string;
  summary?: string;
  items: Content[];
}
export interface PersonDetails {
  id: string;
  name: string;
  originalName?: string;
  url: string;
  photo?: string;
  facts?: { label: string; value: string }[];
  careers: FilmographyGroup[];
}
export interface Details extends Content {
  favs?: string;
  description: string;
  translators: Translator[];
  episodes: Episode[];
  year?: string;
  genres?: string[];
  duration?: string;
  releaseDate?: string;
  countries?: string[];
  ageRating?: string;
  ratings?: Rating[];
  selectedTranslatorId?: string;
  directors?: PersonSummary[];
  actors?: PersonSummary[];
  schedule?: ScheduleEpisode[];
  franchiseTitle?: string;
  parts?: FranchisePart[];
  rankings?: Ranking[];
  trailerAvailable?: boolean;
  comments?: number;
}
export interface Comment {
  id: string;
  author: string;
  date?: string;
  likes?: number;
  level: number;
  text: { text: string; spoiler?: true }[];
}
export interface StreamVariant {
  id: string;
  label: string;
  url: string;
  height?: number;
  mime?: string;
  hdr?: string;
  audio?: string;
}
export interface Subtitle {
  id: string;
  label: string;
  language?: string;
  url: string;
  format?: string;
}
export interface Thumbnail {
  start: number;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface PlaybackSource {
  variants: StreamVariant[];
  subtitles: Subtitle[];
  thumbnails?: string;
  translatorId: string;
  season?: number;
  episode?: number;
}
export interface EpisodeUpdate extends Content {
  date: string;
  season: number;
  episode: number;
  lastEpisode?: number;
  voices: string[];
  mine?: boolean;
}
export interface BookmarkList {
  id: string;
  name: string;
  count?: number;
}
export interface Progress {
  id: string;
  url?: string;
  translatorId?: string;
  providerTranslatorId?: string;
  season?: number;
  episode?: number;
  position: number | null;
  duration?: number;
  completed: boolean;
  updatedAt?: string;
  saveId?: string;
  positionSource?: 'local' | 'unavailable';
}
export interface ContinueItem extends Content {
  progress: Progress;
}
export interface SaveProgress extends Omit<Progress, 'position'> {
  position: number;
  duration: number;
  localOnly?: boolean;
  retry?: boolean;
}
export interface ServiceFailure {
  code: string;
  message: string;
  retryable: boolean;
}
export interface Preferences {
  quality: string;
  translatorId: string;
  subtitleId: string;
  autoNext: boolean;
  seekStep: number;
  subtitleSize: 'small' | 'normal' | 'large' | 'largest';
  subtitlePosition: 'low' | 'middle' | 'high';
  cards: number;
  clock: boolean;
  backdrop: boolean;
  checkUpdates: boolean;
  translate: boolean;
}

export interface Methods {
  status: { params: Record<string, never>; result: Status };
  configure: { params: { mirror: string }; result: Status };
  checkMirror: { params: { mirror: string }; result: { signInRequired: boolean } };
  login: { params: { username: string; password: string }; result: Status };
  logout: { params: Record<string, never>; result: Status };
  collections: { params: { page?: number }; result: Page };
  catalog: {
    params: {
      category?: string;
      collection?: string;
      genre?: string;
      sort?: CatalogSort;
      year?: number;
      page?: number;
    };
    result: Page;
  };
  search: { params: { query: string; page?: number }; result: Page };
  suggest: { params: { query: string }; result: { items: Content[] } };
  details: { params: { url: string; translatorId?: string }; result: Details };
  person: { params: { url: string }; result: PersonDetails };
  trailer: { params: { id: string; url: string }; result: { url: string } };
  comments: { params: { id: string; url: string; page?: number }; result: Page<Comment> };
  streams: {
    params: {
      id: string;
      url: string;
      translatorId: string;
      season?: number;
      episode?: number;
      favs?: string;
    };
    result: PlaybackSource;
  };
  thumbnails: { params: { url: string }; result: { items: Thumbnail[] } };
  subtitle: { params: { url: string }; result: { text: string } };
  newEpisodes: {
    params: Record<string, never>;
    result: { items: EpisodeUpdate[]; partial?: boolean };
  };
  createBookmarkList: { params: { name: string }; result: { id: string; lists: BookmarkList[] } };
  renameBookmarkList: {
    params: { listId: string; name: string };
    result: { id: string; lists: BookmarkList[] };
  };
  deleteBookmarkList: {
    params: { listId: string; name: string };
    result: { id: string; lists: BookmarkList[] };
  };
  bookmarkLists: { params: Record<string, never>; result: BookmarkList[] };
  bookmarks: { params: { listId?: string; page?: number }; result: Page };
  setBookmark: {
    params: { id: string; listId: string; added: boolean };
    result: { success: true };
  };
  setEpisodeWatched: {
    params: { url: string; season: number; episode: number; watched: boolean };
    result: { success: true };
  };
  continueWatching: { params: { page?: number }; result: Page<ContinueItem> };
  progress: {
    params: { id: string; url: string; translatorId?: string; season?: number; episode?: number };
    result: Progress | null;
  };
  saveProgress: {
    params: SaveProgress;
    result: {
      success: true;
      progress: Progress;
      localSaved: true;
      episodeSynced: boolean;
      syncError?: ServiceFailure;
    };
  };
}
