import { api } from '../../api/client';
import type { Episode, PlaybackSource, StreamVariant } from '../../api/types';
import { isPopupOpen } from '../../components/popups';
import { focusFirst } from '../../focus';
import { t } from '../../i18n/i18n';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { setEpisodeWatched } from '../details/watched';
import { currentPreferences, updatePreferences, usePreferences } from '../preferences/preferences';
import { saveProgress, useProgressSync } from '../progress/progress';
import { currentStatus } from '../session/sessionStore';
import {
  createSeekState,
  findVariant,
  nearEnd,
  qualityPreference,
  seekPosition,
  selectVariant,
  videoRectangle,
} from './playback';
import { createPlayerKeys } from './playerKeys';
import {
  createPlayerStore,
  type Feedback,
  isFinishing,
  isNextOffered,
  nextOf,
  type PlayerElements,
  type Selection,
  videoParams,
} from './playerState';
import { createPreview } from './preview';
import { createSubtitles } from './subtitles';

const HIDE_AFTER_MS = 5000;
const SAVE_EVERY_MS = 10000;
const COUNTDOWN_SECONDS = 10;

type Options = Selection & {
  preparedSource?: PlaybackSource;
  /** Where to start, instead of the saved position. */
  startAt?: number;
  onSelection: (selection: Selection) => void;
  onPosition: (position: number | null) => void;
  onClose: () => void;
};
export type Player = ReturnType<typeof createPlayer>;
export type Zone = 'timeline' | 'actions' | 'next' | 'hidden';

const focus = (element: HTMLElement | null | undefined) => {
  element?.focus({ preventScroll: true });
};
const can = (capability: 'progress' | 'watched') => {
  const status = currentStatus();
  return !!status?.account && status.capabilities[capability];
};

/**
 * Plays one title, episode after episode. It lives outside React: the screen only shows its state
 * and lends it the elements.
 */
export function createPlayer(options: Options) {
  const { details, translatorId, episode, onSelection, onPosition, onClose } = options;
  const store = createPlayerStore({ details, translatorId, episode });
  const { getState: state, setState } = store;
  const elements: PlayerElements = {
    video: null,
    stage: null,
    timeline: null,
    actions: null,
    next: null,
    subtitles: null,
    retry: null,
  };
  /** The screen lends an element when it appears, and takes it back with null when it goes. */
  function lend<K extends keyof PlayerElements>(name: K, element: PlayerElements[K]) {
    elements[name] = element;
  }
  const seekState = createSeekState();
  const subtitles = createSubtitles(store, elements);
  const preview = createPreview(store);
  const listeners = new AbortController();

  let controller = new AbortController();
  let streamsRequest = new AbortController();
  /** Goes up with every video, so that events of the one before are told apart. */
  let mediaVersion = 0;
  let isMetadataApplied = false;
  let playsAfterLoad = true;
  let startPosition = 0;
  let preparedSource = options.preparedSource;
  let isLeaving = false;
  let isInBackground = document.hidden;
  let watchedSent = '';
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  let backTimer: ReturnType<typeof setTimeout> | undefined;
  let offerTimer: ReturnType<typeof setTimeout> | undefined;
  let countdownTimer: ReturnType<typeof setInterval> | undefined;
  let saveTimer: ReturnType<typeof setInterval> | undefined;

  const isAway = () => isLeaving || isInBackground || document.hidden;
  const hasEnded = () => elements.video?.ended ?? false;
  /** Where the viewer is, which during a seek is ahead of the video. */
  const place = () =>
    seekState.pending() ? seekState.position() : (elements.video?.currentTime ?? state().position);

  /* Controls */

  function focusNext() {
    if (!isNextOffered(state()) || !state().showControls || isAway() || isPopupOpen()) return;
    focus(elements.next);
  }

  function hideControls() {
    clearTimeout(hideTimer);
    preview.hide();
    setState({ showControls: false });
    focus(elements.stage);
  }

  function showControls() {
    if (isLeaving) return;
    const wasHidden = !state().showControls;
    setState({ showControls: true });
    if (wasHidden && isNextOffered(state())) void afterRender().then(focusNext);
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const { isPaused, countdown, error } = state();
      if (!isPaused && !isPopupOpen() && countdown === null && !error) hideControls();
    }, HIDE_AFTER_MS);
  }

  async function focusZone(zone: Zone) {
    if (zone === 'hidden') {
      hideControls();
      return;
    }
    showControls();
    await afterRender();
    if (isAway() || isPopupOpen()) return;
    const { actions, timeline } = elements;
    if (zone === 'next') focusNext();
    else if (zone === 'timeline' && state().isReady) focus(timeline);
    else if (actions) {
      const toggle = actions.querySelector<HTMLElement>('.player-toggle:not(:disabled)');
      if (toggle) focus(toggle);
      else focusFirst(actions);
    }
  }

  /**
   * Offers the next episode. While the bar is already up, only after a moment without seeking, so
   * that the button does not take a press meant for the timeline.
   */
  function offerNext() {
    clearTimeout(offerTimer);
    if (!isNextOffered(state())) return;
    offerTimer = setTimeout(() => {
      const active = document.activeElement;
      const isFree =
        active === elements.timeline || active === elements.stage || active === document.body;
      if (isFree && !keys.isHeld()) focusNext();
    }, 1000);
  }

  function showFeedback(action: Feedback['action'], amount = 0) {
    setState({ feedback: { action, amount } });
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => {
      setState({ feedback: null });
    }, 650);
  }

  function fail(title: string, text: string) {
    const error = { title, text };
    setState({ error, isLoading: false });
    showControls();
    void afterRender().then(() => {
      if (state().error === error && !isAway() && !isPopupOpen()) focus(elements.retry);
    });
  }

  /* What the app keeps about playback */

  function save(completed = false) {
    const { isReady, duration } = state();
    if (!can('progress') || !isReady || !Number.isFinite(duration) || duration <= 0) return;
    const now = Date.now();
    const { id, url, translatorId, season, episode } = videoParams(state());
    saveProgress({
      id,
      url,
      translatorId,
      season,
      episode,
      position: Math.min(duration, Math.max(0, place())),
      duration,
      completed,
      updatedAt: new Date(now).toISOString(),
      saveId: `${now}-${Math.random().toString(36).slice(2)}`,
    });
  }

  function reportPosition() {
    if (state().isReady && state().duration > 0) onPosition(hasEnded() ? null : place());
  }

  function markWatched() {
    const { episode, details } = state();
    if (!can('watched') || !episode) return;
    const key = `${episode.season}:${episode.episode}`;
    if (watchedSent === key) return;
    watchedSent = key;
    const known = details.episodes.find(
      (item) => item.season === episode.season && item.episode === episode.episode,
    );
    if (known?.watched) return;
    const { season, episode: number } = episode;
    void setEpisodeWatched({ url: details.url, season, episode: number, watched: true });
  }

  /* Opening a video */

  function cancelCountdown() {
    clearInterval(countdownTimer);
    setState({ countdown: null });
  }

  /** The qualities to choose from. */
  function supportedVariants(variants: StreamVariant[]) {
    // Native MIME support is a useful filter, not proof of codec or HDR compatibility.
    const supported = variants.filter(
      ({ mime }) => !mime || elements.video?.canPlayType(mime) !== '',
    );
    return supported.length ? supported : variants;
  }

  function prepareMedia(start: number, plays = true) {
    playsAfterLoad = plays;
    startPosition = start;
    isMetadataApplied = false;
    mediaVersion++;
    setState({ isReady: false, hasFrame: false });
    seekState.reset();
  }

  async function openVariant(variant: StreamVariant) {
    setState({ variant });
    await afterRender();
    if (!isLeaving) elements.video?.load();
  }

  function takePrepared() {
    const prepared = preparedSource;
    preparedSource = undefined;
    const { translatorId, episode } = state();
    const isSame =
      prepared?.translatorId === translatorId &&
      prepared.season === episode?.season &&
      prepared.episode === episode?.episode;
    return isSame ? prepared : undefined;
  }

  async function loadStreams(start: number, isFresh = false) {
    // Of two retries only the last one counts, whichever answers first.
    streamsRequest.abort();
    streamsRequest = new AbortController();
    const { signal } = streamsRequest;
    setState({ progressError: '', isLoading: true });
    try {
      const prepared = isFresh ? undefined : takePrepared();
      const source = prepared ?? (await api.call('streams', videoParams(state()), { signal }));
      if (signal.aborted || isLeaving) return;
      if (isFresh) subtitles.reset(true);
      const choices = supportedVariants(source.variants);
      setState({ source: { ...source, variants: choices }, thumbnails: [], error: null });
      const { quality } = currentPreferences();
      const chosen = selectVariant(choices, quality);
      if (!chosen) throw new Error(t('The source returned no available video streams.'));
      const preferred = quality === 'max' ? null : findVariant(choices, quality);
      if (preferred && qualityPreference(preferred) !== quality) {
        updatePreferences({ quality: qualityPreference(preferred) });
      }
      prepareMedia(start);
      await openVariant(chosen);
    } catch (error) {
      if (!signal.aborted && !isLeaving) fail(t('Could not get the video'), errorText(error));
    }
  }

  /** Where the viewer stopped. Throws when that is not known. */
  async function savedPosition(signal: AbortSignal) {
    const { id, url, translatorId, season, episode } = videoParams(state());
    const params = { id, url, translatorId, season, episode };
    const unsent = useProgressSync
      .getState()
      .pending.find(
        (item) =>
          item.id === id &&
          item.translatorId === translatorId &&
          item.season === season &&
          item.episode === episode,
      );
    const progress = unsent ?? (await api.call('progress', params, { signal }));
    if (!progress?.position || progress.completed) return 0;
    return nearEnd(progress.position, progress.duration ?? 0) ? 0 : progress.position;
  }

  type OpenOptions = { isAutomatic?: boolean; startAt?: number };
  async function open(next: Episode | undefined, { isAutomatic, startAt }: OpenOptions = {}) {
    const { episode } = state();
    save(hasEnded());
    const isOther = next?.season !== episode?.season || next?.episode !== episode?.episode;
    if (isOther && isFinishing(state())) markWatched();
    subtitles.reset(true);
    elements.video?.pause();
    cancelCountdown();
    preview.hide();
    controller.abort();
    streamsRequest.abort();
    controller = new AbortController();
    const { signal } = controller;
    seekState.reset();
    isMetadataApplied = false;
    setState({
      episode: next,
      source: undefined,
      variant: null,
      thumbnails: [],
      position: 0,
      duration: 0,
      isReady: false,
      hasFrame: false,
      isLoading: true,
      error: null,
      progressError: '',
      isResumed: false,
    });
    onSelection({ details: state().details, translatorId: state().translatorId, episode: next });
    let start = startAt ?? 0;
    if (can('progress') && !isAutomatic && startAt === undefined) {
      try {
        start = await savedPosition(signal);
        if (signal.aborted) return;
      } catch (error) {
        if (signal.aborted) return;
        setState({ progressError: errorText(error), isLoading: false });
        await afterRender();
        focusFirst(document.querySelector('[data-progress-error]') ?? undefined);
        return;
      }
    }
    setState({ isResumed: start > 0 });
    await loadStreams(start);
  }

  /* Seeking */

  function applySeek(target: number | null) {
    setState({ position: seekState.position() });
    const { video } = elements;
    if (target === null || !video) return;
    try {
      video.currentTime = target;
    } catch {
      seekState.reset(video.currentTime);
      setState({ position: seekState.position() });
      fail(t('Could not seek'), t('Try seeking again after the video loads.'));
    }
  }

  function seek(direction: number, heldMs = 0) {
    if (!elements.video || !state().isReady) return;
    cancelCountdown();
    const before = seekState.position();
    const { seekStep } = currentPreferences();
    const target = seekPosition(before, state().duration, direction, heldMs, seekStep);
    if (target !== before) applySeek(seekState.request(target));
    const amount = Math.round(state().position - before);
    if (amount) showFeedback('seek', amount);
    showControls();
    preview.show(state().position, 1500);
    offerNext();
  }

  /** The timeline was dragged or clicked. */
  function scrub(position: number) {
    if (!elements.video || !state().isReady) return;
    applySeek(seekState.request(position));
    cancelCountdown();
    showControls();
    offerNext();
  }

  function holdSeek(isHeld: boolean) {
    seekState.hold(isHeld);
    if (!isHeld) setState({ position: seekState.position() });
  }

  function startOver() {
    if (!state().isReady) return;
    setState({ isResumed: false });
    applySeek(seekState.request(0));
    void focusZone('actions');
  }

  /* The video element */

  /** Events of a video that was replaced still arrive for a while. */
  function isCurrentVideo(video: HTMLVideoElement) {
    const { variant } = state();
    if (!variant || isLeaving) return false;
    const absolute = (url: string) => new URL(url, location.href).href;
    return !video.currentSrc || absolute(video.currentSrc) === absolute(variant.url);
  }

  function layoutVideo() {
    const { video, stage } = elements;
    const bounds = stage?.getBoundingClientRect();
    if (!video || !bounds?.width || !bounds.height) return;
    const { videoWidth, videoHeight } = video;
    const { fit } = state();
    setState({
      hasPicture: videoWidth > 0 && videoHeight > 0,
      picture: videoRectangle(videoWidth, videoHeight, bounds.width, bounds.height, fit),
    });
  }

  function applySpeed() {
    const { video } = elements;
    const { speed, isReady } = state();
    if (!video || (video.playbackRate === 1 && speed === 1)) return;
    try {
      video.defaultPlaybackRate = video.playbackRate = speed;
      // webOS TVs freeze the picture above normal speed until the next seek, so seek to the same
      // place.
      if (isReady) video.currentTime = place();
    } catch {
      setState({ speed: video.playbackRate });
    }
  }

  async function onMetadata(video: HTMLVideoElement) {
    if (!state().variant || isLeaving) return;
    layoutVideo();
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    setState({ duration });
    if (isMetadataApplied || !isCurrentVideo(video)) return;
    isMetadataApplied = true;
    const version = mediaVersion;
    setState({ isReady: true, error: null });
    applySpeed();
    seekState.reset(video.currentTime || 0);
    const last = Math.max(0, duration - 0.1);
    applySeek(startPosition > 0 ? seekState.request(Math.min(startPosition, last)) : null);
    void subtitles.load();
    if (isAway()) return;
    if (!playsAfterLoad) {
      setState({ isPaused: true });
      video.pause();
      return;
    }
    try {
      await video.play();
    } catch {
      if (version !== mediaVersion) return;
      setState({ isPaused: true });
      showControls();
    }
  }

  async function onFrame(video: HTMLVideoElement) {
    if (video.readyState < 2 || !isMetadataApplied || !isCurrentVideo(video)) return;
    layoutVideo();
    setState({ isLoading: false });
    if (state().hasFrame) return;
    setState({ hasFrame: true });
    const version = mediaVersion;
    await afterRender();
    if (isAway() || version !== mediaVersion) return;
    const active = document.activeElement;
    const isFree = !active?.closest('.player') || active === elements.stage;
    if (isFree && !isPopupOpen()) void focusZone('timeline');
    else showControls();
  }

  function onTime(video: HTMLVideoElement, isSettled: boolean) {
    if (!state().isReady) return;
    applySeek(seekState.observe(video.currentTime, video.seeking, isSettled));
  }

  function onPause() {
    setState({ isPaused: true });
    if (isLeaving) return;
    if (!isInBackground) {
      save(hasEnded());
      reportPosition();
    }
    showControls();
  }

  function onEnded() {
    if (isLeaving) return;
    if (seekState.pending() && seekState.position() < state().duration - 1) return;
    setState({ isPaused: true });
    save(true);
    showControls();
    markWatched();
    if (isPopupOpen()) cancelCountdown();
    else if (!isAway() && nextOf(state()) && currentPreferences().autoNext) startCountdown();
  }

  function startCountdown() {
    clearInterval(countdownTimer);
    setState({ countdown: COUNTDOWN_SECONDS });
    void afterRender().then(() => {
      if (isPopupOpen()) cancelCountdown();
      else document.querySelector<HTMLElement>('.next-start')?.focus();
    });
    countdownTimer = setInterval(() => {
      const { countdown } = state();
      if (countdown === null || isPopupOpen()) cancelCountdown();
      else if (countdown > 1) setState({ countdown: countdown - 1 });
      else playNext(true);
    }, 1000);
  }

  function onMediaError(video: HTMLVideoElement) {
    if (!state().variant || isLeaving) return;
    if (video.error?.code === MediaError.MEDIA_ERR_NETWORK) {
      fail(
        t('The network interrupted playback'),
        t('Check your connection and load the video again.'),
      );
      return;
    }
    fail(
      t('Could not play this format'),
      t('The TV could not open this stream. Choose another available quality or voiceover.'),
    );
  }

  /** React puts the element on the screen; from there on it belongs to the player. */
  function attachVideo(video: HTMLVideoElement) {
    elements.video = video;
    const attached = new AbortController();
    const on = (name: string, listener: () => void) => {
      video.addEventListener(name, listener, { signal: attached.signal });
    };
    on('resize', layoutVideo);
    on('loadedmetadata', () => void onMetadata(video));
    for (const name of ['loadeddata', 'canplay', 'playing']) on(name, () => void onFrame(video));
    on('timeupdate', () => {
      onTime(video, false);
    });
    on('seeked', () => {
      onTime(video, true);
    });
    on('durationchange', () => {
      if (state().isReady && Number.isFinite(video.duration)) {
        setState({ duration: video.duration });
      }
    });
    on('play', () => {
      setState({ isPaused: false });
      showControls();
    });
    on('pause', onPause);
    on('ended', onEnded);
    on('error', () => {
      onMediaError(video);
    });
    on('waiting', () => {
      setState({ isLoading: true });
    });
    return () => {
      attached.abort();
      elements.video = null;
    };
  }

  /* What the viewer does */

  function toggle() {
    showControls();
    const { video } = elements;
    if (!video || !state().isReady) return;
    if (!video.paused) {
      video.pause();
      showFeedback('pause');
      return;
    }
    video.play().then(
      () => {
        if (!isAway()) showFeedback('play');
      },
      () => {
        if (!isLeaving) fail(t('Could not resume'), t('Start the video again.'));
      },
    );
  }

  /** The TV's own play and pause keys, which never do the opposite. */
  function setPlaying(plays: boolean) {
    const { video } = elements;
    if (!video) return;
    if (video.paused === plays) toggle();
    else if (state().isReady) showFeedback(plays ? 'play' : 'pause');
  }

  function playNext(isAutomatic = false) {
    const next = nextOf(state());
    cancelCountdown();
    if (next) void open(next, { isAutomatic });
  }

  function changeQuality(quality: string) {
    const { source, variant } = state();
    const chosen = findVariant(source?.variants ?? [], quality);
    if (!chosen) return;
    updatePreferences({ quality });
    if (chosen.id === variant?.id) return;
    save();
    const { video } = elements;
    prepareMedia(place(), !!video && !video.paused);
    video?.pause();
    setState({ error: null, isLoading: true });
    void openVariant(chosen);
  }

  function changeSubtitles(subtitleId: string) {
    // The same choice once more tries again after a failure.
    if (subtitleId === currentPreferences().subtitleId) void subtitles.load();
    else updatePreferences({ subtitleId });
  }

  function changeSpeed(speed: number) {
    setState({ speed });
    applySpeed();
  }

  function toggleFit() {
    if (state().hasPicture) {
      setState({ fit: state().fit === 'contain' ? 'cover' : 'contain' });
      layoutVideo();
    }
    showControls();
  }

  function toggleSettings(isSettingsOpen: boolean) {
    setState({ isSettingsOpen });
    showControls();
  }

  /* Leaving */

  function disarmBack() {
    clearTimeout(backTimer);
    if (state().isBackArmed) setState({ isBackArmed: false });
  }

  function close() {
    disarmBack();
    save(hasEnded());
    isLeaving = true;
    elements.video?.pause();
    if (isFinishing(state())) {
      // Left during the credits, so the series page goes on to the next episode.
      const next = nextOf(state());
      const { details, translatorId } = state();
      if (next) onSelection({ details, translatorId, episode: next });
      markWatched();
    }
    onClose();
  }

  /** Back clears the picture first, and closes the player when pressed again. */
  function requestBack() {
    const { countdown, progressError, error, isBackArmed, showControls, hasFrame } = state();
    if (countdown !== null) {
      disarmBack();
      cancelCountdown();
      return;
    }
    if (progressError || error || isBackArmed) {
      close();
      return;
    }
    // There is no picture to clear before the video starts or after it ends.
    if (showControls && hasFrame && !hasEnded()) {
      hideControls();
      return;
    }
    clearTimeout(backTimer);
    setState({ isBackArmed: true });
    backTimer = setTimeout(disarmBack, 2000);
  }

  const keys = createPlayerKeys({
    store,
    elements,
    toggle,
    setPlaying,
    seek,
    holdSeek,
    focusZone,
    showControls,
    disarmBack,
  });

  /** The TV shows another app, and may close this one without a word. */
  function onPageExit() {
    if (isLeaving) return;
    isInBackground = true;
    clearTimeout(feedbackTimer);
    setState({ feedback: null });
    keys.release();
    save(hasEnded());
    reportPosition();
    elements.video?.pause();
    cancelCountdown();
  }
  function onVisibility() {
    isInBackground = document.hidden;
    if (isInBackground) onPageExit();
  }

  function start() {
    const { signal } = listeners;
    document.addEventListener('keydown', keys.onKeyDown, { capture: true, signal });
    document.addEventListener('keyup', keys.onKeyUp, { capture: true, signal });
    document.addEventListener('visibilitychange', onVisibility, { signal });
    window.addEventListener('pagehide', onPageExit, { signal });
    window.addEventListener('pageshow', onVisibility, { signal });
    window.addEventListener('resize', layoutVideo, { signal });
    window.addEventListener('blur', keys.release, { signal });
    saveTimer = setInterval(() => {
      if (!elements.video || elements.video.paused) return;
      save();
      reportPosition();
    }, SAVE_EVERY_MS);
    void open(state().episode, { startAt: options.startAt });
  }

  const stops = [
    usePreferences.subscribe((preferences, before) => {
      if (preferences.subtitleId !== before.subtitleId) void subtitles.load();
    }),
    store.subscribe((next, before) => {
      if (isNextOffered(next) !== isNextOffered(before)) void afterRender().then(offerNext);
    }),
  ];

  function dispose() {
    if (!isLeaving) save(hasEnded());
    isLeaving = true;
    for (const stop of stops) stop();
    listeners.abort();
    controller.abort();
    streamsRequest.abort();
    subtitles.reset(true);
    for (const timer of [hideTimer, feedbackTimer, backTimer, offerTimer]) clearTimeout(timer);
    clearInterval(saveTimer);
    cancelCountdown();
    preview.hide();
    const { video } = elements;
    if (!video) return;
    // The TV has one decoder, which has to be free before the next video.
    video.pause();
    video.removeAttribute('src');
    video.load();
  }

  return {
    store,
    lend,
    subtitles,
    preview,
    attachVideo,
    start,
    dispose,
    open,
    playNext,
    cancelCountdown,
    /** Tries once more to find out where the viewer stopped. */
    retryProgress: () => void open(state().episode),
    playFromStart: () => void loadStreams(0),
    /** Gets new addresses for the video, as the old ones may have expired. */
    reload: () => void loadStreams(state().position, true),
    toggle,
    scrub,
    startOver,
    changeQuality,
    changeSubtitles,
    changeSpeed,
    toggleFit,
    toggleSettings,
    showControls,
    disarmBack,
    close,
    requestBack,
  };
}
