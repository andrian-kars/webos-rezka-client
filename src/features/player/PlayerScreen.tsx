import { useCallback } from 'react';
import { useStore } from 'zustand';
import { ClockText } from '../../components/ClockText';
import { AppIcon } from '../../components/AppIcon';
import { useT } from '../../i18n/i18n';
import { classes, formatClock } from '../../lib/text';
import { usePreferences } from '../preferences/preferences';
import { useSite } from '../translation/siteText';
import { NextCountdown, NextOffer } from './NextEpisode';
import type { Player } from './player';
import { PlayerControls } from './PlayerControls';
import { showsSkeleton, type SubtitleTrack } from './playerState';

function Track({ player, track }: { player: Player; track: SubtitleTrack }) {
  // React has no props for what happens to a track.
  const attach = useCallback(
    (element: HTMLTrackElement) => {
      const attached = new AbortController();
      const { signal } = attached;
      const { subtitles } = player;
      element.addEventListener('load', subtitles.apply, { signal });
      element.addEventListener('cuechange', subtitles.render, { signal });
      const fail = () => {
        subtitles.fail(track);
      };
      element.addEventListener('error', fail, { signal });
      return () => {
        attached.abort();
      };
    },
    [player, track],
  );
  return (
    <track
      ref={attach}
      kind="subtitles"
      src={track.blobUrl}
      srcLang={track.language}
      label={track.label}
      data-subtitle-id={track.id}
    />
  );
}

function Stage({ player }: { player: Player }) {
  const t = useT();
  const { variant, picture, isPaused, subtitleTracks } = useStore(player.store);
  const attachVideo = useCallback(
    (element: HTMLVideoElement) => player.attachVideo(element),
    [player],
  );
  return (
    <div
      ref={(element) => {
        player.lend('stage', element);
      }}
      className="player-stage"
      tabIndex={0}
      role="button"
      aria-label={t(isPaused ? 'Play video' : 'Pause video')}
      aria-keyshortcuts="Enter Space ArrowLeft ArrowRight"
      onClick={player.toggle}
    >
      <video
        ref={attachVideo}
        src={variant?.url}
        style={picture ?? { left: 0, top: 0, width: '100%', height: '100%' }}
        playsInline
        preload="metadata"
      >
        {subtitleTracks.map((track) => (
          <Track key={track.blobUrl} player={player} track={track} />
        ))}
      </video>
    </div>
  );
}

function FeedbackBadge({ player }: { player: Player }) {
  const t = useT();
  const feedback = useStore(player.store, (state) => state.feedback);
  if (!feedback) return null;
  const { action, amount } = feedback;
  if (action !== 'seek') {
    return (
      <div className="player-feedback" data-action-feedback data-action={action} role="status">
        <AppIcon name={action} />
        <span className="sr-only">{t(action === 'play' ? 'Playing' : 'Pause')}</span>
      </div>
    );
  }
  const isBack = amount < 0;
  return (
    <div
      className={classes('player-feedback', isBack ? 'backward' : 'forward')}
      data-action-feedback
      data-action={action}
      role="status"
    >
      <AppIcon name={isBack ? 'seek-left' : 'seek-right'} />
      <span>{t('{n} sec', { n: isBack ? amount : `+${amount}` })}</span>
    </div>
  );
}

function PlayerSkeleton() {
  return (
    <div className="player-skeleton" data-skeleton="player" aria-hidden="true">
      <div className="skeleton-block skeleton-video" />
      <div className="skeleton-player-controls">
        <div className="skeleton-block skeleton-timeline" />
        <div className="skeleton-player-actions">
          <span className="skeleton-block" />
          <span className="skeleton-block" />
          <span className="skeleton-block" />
        </div>
      </div>
    </div>
  );
}

/** Nothing plays until it is known where the viewer stopped, so as not to overwrite it. */
function ProgressDialog({ player, error }: { player: Player; error: string }) {
  const t = useT();
  return (
    <div className="modal-backdrop" data-progress-error data-focus-scope>
      <section
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="progress-heading"
      >
        <h2 id="progress-heading">{t('Watch position unavailable')}</h2>
        <p role="alert">{error}</p>
        <div className="actions" data-focus="row">
          <button type="button" className="primary" onClick={player.retryProgress}>
            {t('Retry')}
          </button>
          <button type="button" onClick={player.playFromStart}>
            {t('Start over')}
          </button>
          <button type="button" onClick={player.close}>
            {t('Close player')}
          </button>
        </div>
      </section>
    </div>
  );
}

/** When the video ends if you keep watching, at the chosen speed. */
function EndTime({ player }: { player: Player }) {
  const t = useT();
  const time = useStore(player.store, ({ isReady, duration, position, speed }) => {
    if (!isReady || duration <= 60) return '';
    return formatClock(Date.now() + (Math.max(0, duration - position) / speed) * 1000);
  });
  if (!time) return null;
  return <small className="player-ends">{t('Ends at {time}', { time })}</small>;
}

function PlayerHeading({ player }: { player: Player }) {
  const t = useT();
  const site = useSite();
  const { details, episode } = useStore(player.store);
  const hasClock = usePreferences((state) => state.clock);
  return (
    <header className="player-heading">
      <div>
        <h2>{site.title(details)}</h2>
        {details.type === 'series' && (
          <p className="player-episode">
            {t('Season {season} · Episode {episode}', {
              season: episode?.season ?? '',
              episode: episode?.episode ?? '',
            })}
          </p>
        )}
      </div>
      <div className="player-time">
        {hasClock && <ClockText className="player-clock" />}
        <EndTime player={player} />
      </div>
    </header>
  );
}

function ErrorNotice({ player }: { player: Player }) {
  const t = useT();
  const error = useStore(player.store, (state) => state.error);
  if (!error) return null;
  return (
    <div className="player-error" role="alert">
      <h3>{error.title}</h3>
      <p>{error.text}</p>
      <button
        type="button"
        ref={(element) => {
          player.lend('retry', element);
        }}
        onClick={player.reload}
      >
        {t('Load again')}
      </button>
    </div>
  );
}

function Subtitles({ player }: { player: Player }) {
  const isRaised = useStore(player.store, (state) => state.showControls && !state.isSettingsOpen);
  const size = usePreferences((state) => state.subtitleSize);
  const position = usePreferences((state) => state.subtitlePosition);
  return (
    <div
      ref={(element) => {
        player.lend('subtitles', element);
      }}
      className={classes('player-subtitle-text', isRaised && 'raised')}
      data-size={size}
      data-position={position}
      aria-hidden="true"
    />
  );
}

/** Moving the pointer keeps the bar up, except for the trembling of a Magic Remote in the hand. */
function pointerMoves(player: Player) {
  let last = { x: NaN, y: NaN };
  return ({ clientX: x, clientY: y }: { clientX: number; clientY: number }) => {
    const isStill = Math.abs(x - last.x) + Math.abs(y - last.y) < 4;
    if (isStill || !player.store.getState().showControls) return;
    last = { x, y };
    player.showControls();
  };
}

export function PlayerScreen({ player }: { player: Player }) {
  const t = useT();
  const isSkeleton = useStore(player.store, showsSkeleton);
  const { progressError, isBackArmed, showControls, isSettingsOpen } = useStore(player.store);
  const attach = useCallback(
    (element: HTMLElement) => {
      const onMove = pointerMoves(player);
      element.addEventListener('pointermove', onMove);
      return () => {
        element.removeEventListener('pointermove', onMove);
      };
    },
    [player],
  );
  return (
    <section
      ref={attach}
      className="player"
      data-focus-scope
      aria-label={t('Video player')}
      onPointerDown={player.disarmBack}
    >
      <Stage player={player} />
      <FeedbackBadge player={player} />
      {isBackArmed && (
        <div className="player-back-hint" role="status" aria-live="polite">
          {t('Press Back again to close the player')}
        </div>
      )}
      {isSkeleton && <PlayerSkeleton />}
      {progressError ? (
        <ProgressDialog player={player} error={progressError} />
      ) : (
        <div
          className={classes(
            'player-overlay',
            (!showControls || isSettingsOpen) && 'controls-hidden',
          )}
          inert={!showControls}
        >
          <PlayerHeading player={player} />
          <ErrorNotice player={player} />
          <NextCountdown player={player} />
          <NextOffer player={player} />
          <PlayerControls player={player} isHidden={isSkeleton} />
        </div>
      )}
      <Subtitles player={player} />
    </section>
  );
}
