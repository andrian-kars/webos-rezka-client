import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Details, Episode, PlaybackSource, StreamVariant, Thumbnail } from '../../api/types';
import { nearEnd, nextEpisode } from './playback';

export type Selection = { details: Details; translatorId: string; episode?: Episode };
export type SubtitleTrack = {
  id: string;
  label: string;
  language: string;
  sourceUrl: string;
  blobUrl: string;
};
export type Feedback = { action: 'play' | 'pause' | 'seek'; amount: number };

export type PlayerState = Selection & {
  source?: PlaybackSource;
  variant: StreamVariant | null;
  isLoading: boolean;
  /** The video knows its length and can seek. */
  isReady: boolean;
  /** The first picture is on the screen. */
  hasFrame: boolean;
  isPaused: boolean;
  position: number;
  duration: number;
  speed: number;
  error: { title: string; text: string } | null;
  /** Why it is not known where the viewer stopped. */
  progressError: string;
  /** Playback went on from where the viewer stopped. */
  isResumed: boolean;
  showControls: boolean;
  isSettingsOpen: boolean;
  isBackArmed: boolean;
  feedback: Feedback | null;
  /** Seconds until the next episode starts by itself. */
  countdown: number | null;
  subtitleTracks: SubtitleTrack[];
  subtitleError: string;
  thumbnails: Thumbnail[];
  previewTime: number | null;
  fit: 'contain' | 'cover';
  hasPicture: boolean;
  picture: { left: number; top: number; width: number; height: number } | null;
};
export type PlayerStore = StoreApi<PlayerState>;

/** The elements that the player works with, set while it is on the screen. */
export type PlayerElements = {
  video: HTMLVideoElement | null;
  stage: HTMLElement | null;
  timeline: HTMLInputElement | null;
  actions: HTMLElement | null;
  next: HTMLButtonElement | null;
  subtitles: HTMLElement | null;
  retry: HTMLButtonElement | null;
};

export const createPlayerStore = (selection: Selection): PlayerStore =>
  createStore<PlayerState>(() => ({
    ...selection,
    source: undefined,
    variant: null,
    isLoading: true,
    isReady: false,
    hasFrame: false,
    isPaused: true,
    position: 0,
    duration: 0,
    speed: 1,
    error: null,
    progressError: '',
    isResumed: false,
    showControls: true,
    isSettingsOpen: false,
    isBackArmed: false,
    feedback: null,
    countdown: null,
    subtitleTracks: [],
    subtitleError: '',
    thumbnails: [],
    previewTime: null,
    fit: 'contain',
    hasPicture: false,
    picture: null,
  }));

export const nextOf = ({ details, episode }: PlayerState) =>
  nextEpisode(details.episodes, episode?.season, episode?.episode);

/** During the credits the bar offers the next episode, and this one counts as watched. */
export const isFinishing = ({ isReady, position, duration }: PlayerState) =>
  isReady && nearEnd(position, duration);

export const isNextOffered = (state: PlayerState) =>
  isFinishing(state) && state.countdown === null && !state.error && nextOf(state) !== null;

export const showsSkeleton = ({ isLoading, hasFrame, progressError, error }: PlayerState) =>
  isLoading && !hasFrame && !progressError && !error;

/** Names a video for the service. */
export function videoParams({ details, translatorId, episode }: Selection) {
  const { id, url, favs } = details;
  return { id, url, favs, translatorId, season: episode?.season, episode: episode?.episode };
}

export function formatTime(value: number) {
  const seconds = Math.max(0, Math.floor(value || 0));
  const two = (part: number) => String(part).padStart(2, '0');
  const hours = seconds >= 3600 ? `${Math.floor(seconds / 3600)}:` : '';
  return `${hours}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
