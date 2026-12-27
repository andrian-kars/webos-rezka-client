import { api, ApiError } from '../../api/client';
import type { Subtitle } from '../../api/types';
import { t } from '../../i18n/i18n';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { currentPreferences } from '../preferences/preferences';
import {
  type PlayerElements,
  type PlayerStore,
  type SubtitleTrack,
  videoParams,
} from './playerState';

export type Subtitles = ReturnType<typeof createSubtitles>;

/** Loads the chosen subtitles and draws them. */
export function createSubtitles(store: PlayerStore, elements: PlayerElements) {
  let controller = new AbortController();
  let activeId = '';

  /**
   * Drawn here and not by the video element, which cuts them off when the picture fills the
   * screen.
   */
  function render() {
    const cues = Array.from(elements.video?.textTracks ?? [])
      .filter((track) => track.mode === 'hidden')
      .flatMap((track) => Array.from(track.activeCues ?? []) as VTTCue[]);
    const lines = cues.map((cue) => {
      const line = document.createElement('p');
      const text = document.createElement('span');
      text.append(cue.getCueAsHTML());
      line.append(text);
      return line;
    });
    elements.subtitles?.replaceChildren(...lines);
  }

  function apply() {
    const tracks = elements.video?.querySelectorAll<HTMLTrackElement>('track') ?? [];
    for (const element of Array.from(tracks)) {
      element.track.mode = element.dataset.subtitleId === activeId ? 'hidden' : 'disabled';
    }
    render();
  }

  /** Takes the subtitles off the picture; `isForGood` when another video comes. */
  function reset(isForGood = false) {
    controller.abort();
    controller = new AbortController();
    activeId = '';
    store.setState({ subtitleError: '' });
    apply();
    if (!isForGood) return;
    for (const track of store.getState().subtitleTracks) URL.revokeObjectURL(track.blobUrl);
    store.setState({ subtitleTracks: [] });
  }

  async function request(selected: Subtitle, signal: AbortSignal) {
    try {
      return await api.call('subtitle', { url: selected.url }, { signal });
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'BLOCKED_URL') throw error;
      // The TV stops the idle service, which then no longer knows the subtitles it offered, so it
      // lists them again.
      const fresh = await api.call('streams', videoParams(store.getState()), { signal });
      const renewed = fresh.subtitles.find((item) => item.id === selected.id);
      if (!renewed) throw error;
      return api.call('subtitle', { url: renewed.url }, { signal });
    }
  }

  async function fetchTrack(selected: Subtitle, signal: AbortSignal): Promise<SubtitleTrack> {
    const { text } = await request(selected, signal);
    return {
      id: selected.id,
      label: selected.label,
      language: selected.language ?? 'und',
      sourceUrl: selected.url,
      blobUrl: URL.createObjectURL(new Blob([text], { type: 'text/vtt' })),
    };
  }

  async function load() {
    reset();
    const { signal } = controller;
    const { source, subtitleTracks } = store.getState();
    const { subtitleId } = currentPreferences();
    const selected = source?.subtitles.find((item) => item.id === subtitleId);
    if (!selected) return;
    const isLoaded = subtitleTracks.some(
      (track) => track.id === selected.id && track.sourceUrl === selected.url,
    );
    if (!isLoaded) {
      try {
        const track = await fetchTrack(selected, signal);
        if (signal.aborted) {
          URL.revokeObjectURL(track.blobUrl);
          return;
        }
        store.setState((state) => ({ subtitleTracks: [...state.subtitleTracks, track] }));
      } catch (error) {
        if (signal.aborted) return;
        const subtitleError = t('Could not load the subtitles. {error}', {
          error: errorText(error),
        });
        store.setState({ subtitleError });
        return;
      }
    }
    activeId = selected.id;
    await afterRender();
    if (!signal.aborted) apply();
  }

  function fail(failed: SubtitleTrack) {
    const { subtitleTracks } = store.getState();
    if (!subtitleTracks.includes(failed)) return;
    URL.revokeObjectURL(failed.blobUrl);
    store.setState({ subtitleTracks: subtitleTracks.filter((track) => track !== failed) });
    if (activeId !== failed.id) return;
    activeId = '';
    store.setState({ subtitleError: t('The subtitles are in an unsupported format.') });
  }

  return { render, apply, reset, load, fail };
}
