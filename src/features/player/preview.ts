import { api } from '../../api/client';
import type { PlaybackSource } from '../../api/types';
import type { PlayerStore } from './playerState';

/** The picture above the timeline, at the pointer or at the place the arrows seek to. */
export function createPreview(store: PlayerStore) {
  let askedFor: PlaybackSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  /** One request for each video, and only once someone looks for a place in it. */
  async function loadThumbnails() {
    const { source } = store.getState();
    if (!source?.thumbnails || askedFor === source) return;
    askedFor = source;
    try {
      const { items } = await api.call('thumbnails', { url: source.thumbnails });
      if (store.getState().source === source) store.setState({ thumbnails: items });
    } catch {
      // The time shows without a picture.
    }
  }

  function hide() {
    clearTimeout(timer);
    store.setState({ previewTime: null });
  }

  function show(previewTime: number, hideAfter = 0) {
    clearTimeout(timer);
    store.setState({ previewTime });
    void loadThumbnails();
    if (hideAfter) timer = setTimeout(hide, hideAfter);
  }

  return { show, hide };
}
