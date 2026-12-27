import { api } from '../../api/client';
import type { Details } from '../../api/types';
import { beginRequest, type ScreenRequest, useScreen } from '../../app/request';
import { currentRoute, replaceRoute, type Screen } from '../../app/router';
import { focusItem } from '../../focus';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import { findOnSite } from '../browse/topFilms';
import { nearEnd, nextEpisode } from '../player/playback';
import { offeredVoiceovers, selectVoiceover } from '../player/voiceovers';
import { currentPreferences, updatePreferences } from '../preferences/preferences';
import { type DetailsState, useDetails } from './detailsStore';
import { introduce } from './open';

const { getState: state, setState: setDetails } = useDetails;

function firstVoiceover(details: Details) {
  const { resumeFrom } = state();
  return selectVoiceover(offeredVoiceovers(details.translators), {
    preferred: currentPreferences().translatorId,
    watched: resumeFrom?.translatorId ?? resumeFrom?.providerTranslatorId,
    siteSelected: details.selectedTranslatorId,
  });
}

/** The episode to go on with: the one chosen, the one after it if it is over, or a new one. */
function firstEpisode({ episodes }: Details, keepsEpisode: boolean) {
  const { season, episode, resumeFrom } = state();
  const wanted = keepsEpisode ? { season, episode } : resumeFrom;
  const found = episodes.find(
    (item) => item.season === wanted?.season && item.episode === wanted.episode,
  );
  const isOver =
    !keepsEpisode &&
    resumeFrom &&
    (resumeFrom.completed || nearEnd(resumeFrom.position ?? 0, resumeFrom.duration ?? 0));
  const next = found && isOver ? nextEpisode(episodes, found.season, found.episode) : null;
  return next ?? found ?? episodes.find((item) => !item.watched) ?? episodes.at(0);
}

/** A film from the IMDb list has no address yet. Once found, it is a title like any other. */
async function findAddress({ signal, isCurrent }: ScreenRequest) {
  const { url, imdb, title } = currentRoute();
  if (url || !imdb) return;
  const found = await findOnSite(imdb, signal);
  if (!isCurrent()) return;
  replaceRoute({ name: 'details', title, url: found.url });
  introduce(found);
}

type LoadOptions = { translatorId?: string; keepsEpisode?: boolean };

async function loadDetails(
  request: ScreenRequest,
  { translatorId, keepsEpisode = false }: LoadOptions = {},
) {
  useScreen.setState({ isLoading: true, error: '' });
  const load = (wanted?: string) =>
    api.call(
      'details',
      { url: currentRoute().url ?? '', translatorId: wanted },
      { signal: request.signal },
    );
  try {
    await findAddress(request);
    if (!request.isCurrent()) return;
    let details = await load(translatorId);
    if (!request.isCurrent()) return;
    const chosen = translatorId ?? firstVoiceover(details);
    const shown = details.selectedTranslatorId ?? details.translators.at(0)?.id;
    // The page lists the episodes of the voiceover that the site has selected. A film has none, so
    // for it nothing more is asked from the site.
    if (!translatorId && chosen && chosen !== shown && details.type === 'series') {
      setDetails({ details, translatorId: chosen });
      details = await load(chosen);
      if (!request.isCurrent()) return;
    }
    const isListed = details.translators.some((item) => item.id === chosen);
    const episode = firstEpisode(details, keepsEpisode);
    setDetails({
      details,
      translatorId: isListed ? chosen : (details.selectedTranslatorId ?? shown ?? ''),
      season: episode?.season ?? 1,
      episode: episode?.episode,
    });
    if (!details.schedule?.some((item) => item.season === state().scheduleSeason)) {
      const scheduleSeason = details.schedule?.at(0)?.season;
      setDetails({ scheduleSeason, isScheduleExpanded: false });
    }
    useScreen.setState({ isLoading: false });
  } catch (error) {
    if (request.isCurrent()) useScreen.setState({ isLoading: false, error: errorText(error) });
  }
}

export const retryDetails = () => void loadDetails(beginRequest());

type Saved = Pick<
  DetailsState,
  'summary' | 'season' | 'episode' | 'scheduleSeason' | 'isScheduleExpanded' | 'arePartsExpanded'
>;
/** Whether the page was left with an episode chosen, which then stays chosen. */
let keepsEpisode = false;

export const detailsScreen: Screen = {
  capture(): Saved {
    const { summary, season, episode } = state();
    const { scheduleSeason, isScheduleExpanded, arePartsExpanded } = state();
    return { summary, season, episode, scheduleSeason, isScheduleExpanded, arePartsExpanded };
  },
  prepare(saved) {
    keepsEpisode = saved !== undefined;
    if (saved) setDetails(saved as Saved);
  },
  load: (request) => loadDetails(request, { keepsEpisode }),
};

export function changeVoiceover(translatorId: string) {
  setDetails({ translatorId });
  updatePreferences({ translatorId });
  void loadDetails(beginRequest(), { translatorId, keepsEpisode: true });
}

export function changeSeason(season: number) {
  const first = state().details?.episodes.find((item) => item.season === season);
  setDetails({ season, episode: first?.episode });
}

export function chooseEpisode(episode: number) {
  setDetails({ episode });
}

export function changeScheduleSeason(scheduleSeason: number) {
  setDetails({ scheduleSeason, isScheduleExpanded: false });
}

export const PARTS_SHOWN = 3;
/** Opens the list of all parts, with the focus on the first one that was hidden. */
export async function toggleParts(toggle: HTMLElement) {
  const arePartsExpanded = !state().arePartsExpanded;
  setDetails({ arePartsExpanded });
  await afterRender();
  const rows = toggle.parentElement?.querySelectorAll<HTMLButtonElement>('.franchise-row') ?? [];
  const opened = Array.from(rows)
    .slice(PARTS_SHOWN)
    .find((row) => !row.disabled);
  focusItem((arePartsExpanded && opened) || toggle);
}
