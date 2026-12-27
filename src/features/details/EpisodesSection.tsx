import type { Details, Episode } from '../../api/types';
import { useScreen } from '../../app/request';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { classes } from '../../lib/text';
import { useSite } from '../translation/siteText';
import { changeSeason, chooseEpisode } from './details';
import { useDetails } from './detailsStore';

type ButtonProps = { item: Episode; isSelected: boolean; isDisabled: boolean };

function EpisodeButton({ item, isSelected, isDisabled }: ButtonProps) {
  const t = useT();
  const site = useSite();
  const { season, episode, title, watched } = item;
  const name = t('Episode {n}', { n: episode });
  return (
    <button
      type="button"
      className={classes(isSelected && 'selected')}
      data-nav-id={`episode-${season}-${episode}`}
      data-focus-default={isSelected || undefined}
      aria-label={watched ? t('Episode {n}, watched', { n: episode }) : name}
      aria-pressed={isSelected}
      disabled={isDisabled}
      onClick={() => {
        chooseEpisode(episode);
      }}
    >
      <span className="episode-number">{String(episode).padStart(2, '0')}</span>
      <span className="episode-name">{site.text(title) || name}</span>
      {watched && <span className="episode-watched">{t('Watched')}</span>}
    </button>
  );
}

export function EpisodesSection({ details }: { details: Details }) {
  const t = useT();
  const isLoading = useScreen((state) => state.isLoading);
  const { season, episode, isStarting } = useDetails();
  const isDisabled = isLoading || isStarting;
  const seasons = [...new Set(details.episodes.map((item) => item.season))];
  const episodes = details.episodes.filter((item) => item.season === season);
  if (!seasons.length) return null;
  return (
    <section className="detail-episodes" data-focus="area" aria-label={t('Choose an episode')}>
      <div className="detail-episodes-heading">
        <h2>{t('Episodes')}</h2>
        <TvSelect
          label={t('Season')}
          value={season}
          options={seasons.map((value) => ({ value, label: t('Season {n}', { n: value }) }))}
          isDisabled={isDisabled}
          onChange={changeSeason}
        />
        <span className="detail-episode-count">{episodes.length}</span>
      </div>
      <div className="episode-grid" data-focus="grid">
        {episodes.map((item) => (
          <EpisodeButton
            key={item.episode}
            item={item}
            isSelected={item.episode === episode}
            isDisabled={isDisabled}
          />
        ))}
      </div>
    </section>
  );
}
