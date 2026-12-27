import type { EpisodeUpdate } from '../../api/types';
import { useScreen } from '../../app/request';
import { AppIcon } from '../../components/AppIcon';
import { ErrorBox } from '../../components/ErrorBox';
import { SkeletonView } from '../../components/SkeletonView';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { useSession } from '../session/sessionStore';
import { useSite } from '../translation/siteText';
import { groupByDay, openUpdate, retryUpdates, useUpdates } from './updates';

function UpdateRow({ item, isMarked }: { item: EpisodeUpdate; isMarked: boolean }) {
  const t = useT();
  const site = useSite();
  const { date, id, season, episode, lastEpisode, voices } = item;
  const episodes = lastEpisode ? `${episode}–${lastEpisode}` : episode;
  return (
    <button
      className="update-row"
      type="button"
      data-nav-id={`update-${date}-${id}-${season}-${episode}`}
      onClick={() => {
        openUpdate(item);
      }}
    >
      <span className="update-title">
        {isMarked && <AppIcon name="bookmark" />}
        {site.title(item)}
      </span>
      <span className="update-episode">
        {t('Season {season} · Episode {episode}', { season, episode: episodes })}
      </span>
      <span className="update-voices">{voices.map(site.text).join(', ')}</span>
    </button>
  );
}

export function UpdatesScreen() {
  const t = useT();
  const { isLoading, error } = useScreen();
  const { items, isPartial, scope } = useUpdates();
  const hasAccount = useSession((state) => !!state.status?.account);
  const showsMine = hasAccount && scope === 'mine';
  const shown = (items ?? []).filter((item) => !showsMine || item.mine);
  const emptyText = showsMine
    ? t(
        'No new episodes of your series in the last week. Your series are those in your bookmarks and in Continue watching.',
      )
    : t('Nothing here yet');
  return (
    <>
      {hasAccount && (
        <div className="bookmarks-toolbar" data-focus="row">
          <TvSelect
            label={t('Show')}
            value={scope}
            options={[
              { value: 'mine' as const, label: t('My series') },
              { value: 'all' as const, label: t('All series') },
            ]}
            onChange={(value) => {
              useUpdates.setState({ scope: value });
            }}
          />
        </div>
      )}
      {isLoading && !items && <SkeletonView kind="list" />}
      {isLoading && (
        <span className="sr-only" role="status">
          {t('Loading results…')}
        </span>
      )}
      {error && <ErrorBox text={error} onRetry={() => void retryUpdates()} />}
      {items && !shown.length && (
        <p className="empty-message" role="status">
          {emptyText}
        </p>
      )}
      {items && isPartial && showsMine && (
        <p className="muted">
          {t('You have many bookmarks, so only the first ones were checked.')}
        </p>
      )}
      {groupByDay(shown).map((day) => (
        <section key={day.date} className="update-day" data-focus="area" aria-label={day.label}>
          <h2>{day.label}</h2>
          <div className="update-list" data-focus="list">
            {day.items.map((item) => (
              <UpdateRow
                key={`${item.id}-${item.season}-${item.episode}`}
                item={item}
                isMarked={!!item.mine && scope === 'all'}
              />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
