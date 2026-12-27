import { useStore } from 'zustand';
import { AppIcon } from '../../components/AppIcon';
import { TvSelect } from '../../components/TvSelect';
import { type SettingRow, TvSettings } from '../../components/TvSettings';
import { useT } from '../../i18n/i18n';
import { retryWatched, useWatched, watchedError } from '../details/watched';
import { preferenceOptions, updatePreferences, usePreferences } from '../preferences/preferences';
import { retryEpisodeSync, retrySaves, useProgressSync } from '../progress/progress';
import { useSite } from '../translation/siteText';
import { IconButton } from './IconButton';
import { previousEpisode, qualityOrder, qualityPreference } from './playback';
import type { Player } from './player';
import { nextOf } from './playerState';
import { Timeline } from './Timeline';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function EpisodeActions({ player }: { player: Player }) {
  const t = useT();
  const state = useStore(player.store);
  const { details, episode, countdown, isPaused, isResumed } = state;
  const isWaiting = countdown !== null;
  const previous = previousEpisode(details.episodes, episode?.season, episode?.episode);
  return (
    <div className="actions episode-actions">
      {previous && !isWaiting && (
        <IconButton
          icon="previous"
          label={t('Previous episode')}
          onClick={() => void player.open(previous)}
        />
      )}
      <IconButton
        className="player-toggle"
        icon={isPaused ? 'play' : 'pause'}
        label={t(isPaused ? 'Play' : 'Pause')}
        onClick={player.toggle}
      />
      {nextOf(state) && !isWaiting && (
        <IconButton
          icon="next"
          label={t('Next episode')}
          onClick={() => {
            player.playNext();
          }}
        />
      )}
      {isResumed && (
        <IconButton icon="restart" label={t('From the beginning')} onClick={player.startOver} />
      )}
    </div>
  );
}

function QualityControl({ player }: { player: Player }) {
  const t = useT();
  const { source, variant, isLoading } = useStore(player.store);
  const sorted = [...(source?.variants ?? [])].sort(qualityOrder).map(qualityPreference);
  const qualities = [...new Set(sorted)];
  return (
    <TvSelect
      className="player-control-select player-quality"
      label={t('Quality')}
      value={variant ? qualityPreference(variant) : (qualities.at(0) ?? '')}
      options={qualities.map((value) => ({ value, label: value }))}
      isDisabled={isLoading || !source}
      data-player-tooltip={t('Quality')}
      onChange={player.changeQuality}
      trigger={<AppIcon name="quality" />}
    />
  );
}

function SubtitleControl({ player }: { player: Player }) {
  const t = useT();
  const site = useSite();
  const { source, isLoading, subtitleError } = useStore(player.store);
  const subtitleId = usePreferences((state) => state.subtitleId);
  const subtitles = source?.subtitles ?? [];
  const selected = subtitles.find((item) => item.id === subtitleId);
  const state = !subtitles.length
    ? t('Subtitles unavailable')
    : selected
      ? t('Subtitles: {label}', { label: site.text(selected.label) })
      : t('Subtitles off');
  const options = subtitles.map(({ id, label }) => ({ value: id, label: site.text(label) }));
  return (
    <TvSelect
      className="player-control-select player-subtitles"
      label={t('Subtitles')}
      value={selected?.id ?? ''}
      options={[{ value: '', label: t('Off') }, ...options]}
      isDisabled={isLoading || !subtitles.length}
      data-player-tooltip={subtitleError || state}
      onChange={player.changeSubtitles}
      trigger={<AppIcon name="subtitles" />}
    />
  );
}

function FormatButton({ player }: { player: Player }) {
  const t = useT();
  const fit = useStore(player.store, (state) => state.fit);
  const hasPicture = useStore(player.store, (state) => state.hasPicture);
  const format = t(fit === 'contain' ? 'Original format' : 'Fill the screen');
  return (
    <IconButton
      icon="aspect"
      label={t('Screen format')}
      tooltip={hasPicture ? format : t('Format unavailable')}
      aria-disabled={!hasPicture}
      aria-pressed={fit === 'cover'}
      onClick={player.toggleFit}
    />
  );
}

function SettingsControl({ player }: { player: Player }) {
  const t = useT();
  const speed = useStore(player.store, (state) => state.speed);
  const isSeries = useStore(player.store, (state) => state.details.type === 'series');
  const { seekStep, subtitleSize, subtitlePosition, autoNext } = usePreferences();
  const options = preferenceOptions();
  const set =
    (name: 'seekStep' | 'subtitleSize' | 'subtitlePosition') => (value: string | number) => {
      updatePreferences({ [name]: value });
    };
  const rows: SettingRow[] = [
    {
      id: 'speed',
      label: t('Speed'),
      value: speed,
      options: SPEEDS.map((value) => ({ value, label: `${value}×` })),
      onChange: (value) => {
        player.changeSpeed(Number(value));
      },
    },
    {
      id: 'seekStep',
      label: t('Seek step'),
      value: seekStep,
      options: options.seekStep,
      onChange: set('seekStep'),
    },
    {
      id: 'subtitleSize',
      label: t('Subtitle size'),
      value: subtitleSize,
      options: options.subtitleSize,
      onChange: set('subtitleSize'),
    },
    {
      id: 'subtitlePosition',
      label: t('Subtitle position'),
      value: subtitlePosition,
      options: options.subtitlePosition,
      onChange: set('subtitlePosition'),
    },
  ];
  if (isSeries) {
    rows.push({
      id: 'autoNext',
      label: t('Play the next episode'),
      value: Number(autoNext),
      options: [
        { value: 0, label: t('Off') },
        { value: 1, label: t('On') },
      ],
      onChange: (value) => {
        updatePreferences({ autoNext: value === 1 });
      },
    });
  }
  return (
    <TvSettings
      className="player-control-select"
      label={t('Player settings')}
      data-player-tooltip={t('Player settings')}
      rows={rows}
      onToggle={player.toggleSettings}
    />
  );
}

/** Buttons that show up only when something was not saved. */
function RetryButtons() {
  const t = useT();
  const { status, count, episodeError } = useProgressSync();
  const hasWatchedError = useWatched((state) => watchedError(state) !== '');
  const isWatchedBusy = useWatched((state) => state.pending.length > 0);
  return (
    <>
      {status === 'failed' && (
        <IconButton icon="refresh" label={t('Save progress again')} onClick={retrySaves} />
      )}
      {episodeError && (
        <IconButton
          icon="refresh"
          label={t('Sync the episode again')}
          disabled={count > 0}
          onClick={retryEpisodeSync}
        />
      )}
      {hasWatchedError && (
        <IconButton
          icon="refresh"
          label={t('Retry watched marks')}
          disabled={isWatchedBusy}
          onClick={retryWatched}
        />
      )}
    </>
  );
}

export function PlayerControls({ player, isHidden }: { player: Player; isHidden: boolean }) {
  return (
    <footer className="player-controls" style={isHidden ? { display: 'none' } : undefined}>
      <Timeline player={player} />
      <div
        ref={(element) => {
          player.lend('actions', element);
        }}
        className="control-row"
      >
        <EpisodeActions player={player} />
        <div className="actions playback-actions">
          <QualityControl player={player} />
          <SubtitleControl player={player} />
          <FormatButton player={player} />
          <SettingsControl player={player} />
          <RetryButtons />
        </div>
      </div>
    </footer>
  );
}
