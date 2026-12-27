import { useStore } from 'zustand';
import { AppIcon } from '../../components/AppIcon';
import { useT } from '../../i18n/i18n';
import { posterFailed, useSite } from '../translation/siteText';
import type { Player } from './player';
import { IconButton } from './IconButton';
import { isNextOffered } from './playerState';

/** During the credits: the next episode, one press away. */
export function NextOffer({ player }: { player: Player }) {
  const t = useT();
  const isOffered = useStore(player.store, isNextOffered);
  if (!isOffered) return null;
  return (
    <button
      type="button"
      ref={(element) => {
        player.lend('next', element);
      }}
      className="next-offer"
      onClick={() => {
        player.playNext();
      }}
    >
      <AppIcon name="next" />
      {t('Next episode')}
    </button>
  );
}

/** After the end: the next episode starts by itself, unless it is called off. */
export function NextCountdown({ player }: { player: Player }) {
  const t = useT();
  const site = useSite();
  const countdown = useStore(player.store, (state) => state.countdown);
  const details = useStore(player.store, (state) => state.details);
  if (countdown === null) return null;
  return (
    <div
      className="next-countdown"
      data-seconds={countdown}
      role="status"
      aria-label={t('Next episode in {n} seconds', { n: countdown })}
    >
      {details.poster && (
        <img
          src={site.poster(details)}
          alt=""
          onError={(event) => {
            posterFailed(event.currentTarget.src);
          }}
        />
      )}
      <div className="next-countdown-copy">
        <IconButton
          className="next-start"
          icon="next"
          label={t('Watch now')}
          onClick={() => {
            player.playNext(true);
          }}
        />
        <IconButton
          className="next-cancel"
          icon="close"
          label={t('Cancel')}
          data-cancel-next
          onClick={player.cancelCountdown}
        />
      </div>
      <div className="countdown-clock">
        <svg data-countdown-ring viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r="31" className="countdown-track" />
          <circle
            cx="36"
            cy="36"
            r="31"
            className="countdown-progress"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - countdown * 10}
          />
        </svg>
        <strong>{countdown}</strong>
      </div>
    </div>
  );
}
