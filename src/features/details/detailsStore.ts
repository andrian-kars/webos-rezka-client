import { create } from 'zustand';
import type { Content, Details, Episode, Progress } from '../../api/types';
import { onAccountChange } from '../session/sessionStore';

export type DetailsState = {
  details?: Details;
  /** What the list that led here said about the title. */
  summary?: Content;
  /** Where the title was left, for the first choice of a voiceover and an episode. */
  resumeFrom?: Progress;
  /** Undefined when it cannot be told. */
  isBookmarked?: boolean;
  translatorId: string;
  season: number;
  episode?: number;
  scheduleSeason?: number;
  isScheduleExpanded: boolean;
  arePartsExpanded: boolean;
  isDescriptionExpanded: boolean;
  /** Why the video could not be opened. */
  sourceError: string;
  isStarting: boolean;
};

export const noDetails: DetailsState = {
  details: undefined,
  summary: undefined,
  resumeFrom: undefined,
  isBookmarked: undefined,
  translatorId: '',
  season: 1,
  episode: undefined,
  scheduleSeason: undefined,
  isScheduleExpanded: false,
  arePartsExpanded: false,
  isDescriptionExpanded: false,
  sourceError: '',
  isStarting: false,
};

/** The open title and what is chosen on its page. */
export const useDetails = create<DetailsState>(() => noDetails);
onAccountChange(() => {
  useDetails.setState(noDetails);
});

export const chosenEpisode = ({ details, season, episode }: DetailsState): Episode | undefined =>
  details?.episodes.find((item) => item.season === season && item.episode === episode);

/** Names the video that Watch would play; empty when there is nothing to play yet. */
export function selectionKey(state: DetailsState): string {
  const { details, translatorId } = state;
  const chosen = chosenEpisode(state);
  if (!details || !translatorId || (details.type !== 'movie' && !chosen)) return '';
  return JSON.stringify([details.id, translatorId, chosen?.season, chosen?.episode]);
}
