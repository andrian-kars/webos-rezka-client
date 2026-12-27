import type { Details, ScheduleEpisode } from '../../api/types';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { classes } from '../../lib/text';
import { useSite } from '../translation/siteText';
import { changeScheduleSeason } from './details';
import { useDetails } from './detailsStore';
import { orderSchedule } from './facts';

const ROWS_SHOWN = 3;

function ScheduleRow({ item }: { item: ScheduleEpisode }) {
  const t = useT();
  const site = useSite();
  const { season, episode, originalTitle, state } = item;
  const title = site.text(item.title);
  const when = state === 'aired' ? t('Released') : site.text(item.relative) || t('Upcoming');
  return (
    <div
      className={classes(
        'schedule-row',
        item.current && 'current',
        state === 'upcoming' && 'upcoming',
      )}
      role="row"
    >
      <span className="schedule-number" role="cell">
        <b>{String(episode).padStart(2, '0')}</b>
        <small>{t('Season {n}', { n: season })}</small>
      </span>
      <span className="schedule-title" role="cell">
        <strong>{title || t('Episode {n}', { n: episode })}</strong>
        {originalTitle && originalTitle !== title && <small>{originalTitle}</small>}
      </span>
      <span className="schedule-date" role="cell">
        {site.text(item.airDate) || t('Date to be confirmed')}
      </span>
      <span className={`schedule-state ${state}`} role="cell">
        {when}
      </span>
    </div>
  );
}

export function ScheduleSection({ details }: { details: Details }) {
  const t = useT();
  const season = useDetails((state) => state.scheduleSeason);
  const isExpanded = useDetails((state) => state.isScheduleExpanded);
  const { schedule = [] } = details;
  const seasons = [...new Set(schedule.map((item) => item.season))];
  const rows = orderSchedule(schedule.filter((item) => item.season === season));
  if (!rows.length) return null;
  const shown = isExpanded ? rows : rows.slice(0, ROWS_SHOWN);
  return (
    <section
      className="detail-schedule"
      data-focus="area"
      role="region"
      aria-label={t('Release schedule')}
    >
      <div className="detail-extra-heading">
        <div>
          <p className="eyebrow">{t('HDREZKA SCHEDULE')}</p>
          <h2>{t('Release schedule')}</h2>
        </div>
        {seasons.length > 1 && (
          <TvSelect
            label={t('Schedule season')}
            value={season ?? seasons[0]}
            options={seasons.map((value) => ({ value, label: t('Season {n}', { n: value }) }))}
            onChange={changeScheduleSeason}
          />
        )}
      </div>
      <div className="schedule-list" role="table" aria-label={t('Episodes and release dates')}>
        {shown.map((item) => (
          <ScheduleRow key={`${item.season}:${item.episode}`} item={item} />
        ))}
      </div>
      {rows.length > ROWS_SHOWN && (
        <button
          className="quiet schedule-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={() => {
            useDetails.setState({ isScheduleExpanded: !isExpanded });
          }}
        >
          {t(isExpanded ? 'Collapse' : 'Expand')}
        </button>
      )}
    </section>
  );
}
