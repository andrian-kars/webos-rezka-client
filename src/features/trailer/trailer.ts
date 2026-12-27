import { api } from '../../api/client';
import { activeElement, focusFirst } from '../../focus';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { useDetails } from '../details/detailsStore';
import { openPlayer } from '../player/session';
import { onAccountChange } from '../session/sessionStore';
import { noTrailer, useTrailer } from './trailerStore';

let controller = new AbortController();
/** The button that opened it, to give the focus back to. */
let origin: HTMLElement | null = null;

const focusButton = async (id: string) => {
  await afterRender();
  document.querySelector<HTMLElement>(`[data-nav-id="${id}"]`)?.focus({ preventScroll: true });
};

function endTrailer() {
  controller.abort();
  useTrailer.setState(noTrailer);
}
onAccountChange(endTrailer);

export async function openTrailer() {
  const { details, isStarting } = useDetails.getState();
  if (!details?.trailerAvailable || isStarting || openPlayer()) return;
  if (useTrailer.getState().isOpen) return;
  controller = new AbortController();
  const { signal } = controller;
  origin = activeElement();
  useTrailer.setState({ ...noTrailer, isOpen: true, isLoading: true });
  await afterRender();
  focusFirst(document.querySelector('.trailer-backdrop') ?? undefined);
  try {
    const { url } = await api.call('trailer', { id: details.id, url: details.url }, { signal });
    if (signal.aborted) return;
    useTrailer.setState({ url, isLoading: false });
    await focusButton('trailer-start');
  } catch (error) {
    if (!signal.aborted) useTrailer.setState({ error: errorText(error), isLoading: false });
  }
}

/** The film of another site starts only after a press, and gets no keys of the remote. */
export async function startTrailer() {
  useTrailer.setState({ isStarted: true });
  await focusButton('trailer-close');
}

export async function closeTrailer() {
  endTrailer();
  await afterRender();
  origin?.focus({ preventScroll: true });
}
