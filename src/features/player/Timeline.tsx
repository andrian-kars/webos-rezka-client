import type { PointerEvent } from 'react';
import { useStore } from 'zustand';
import { useT } from '../../i18n/i18n';
import { thumbnailAt } from './playback';
import type { Player } from './player';
import { formatTime } from './playerState';

/** The handle is this wide, so its centre never reaches the ends of the timeline. */
const HANDLE = 14;
const PREVIEW_WIDTH = 272;

function Preview({ player }: { player: Player }) {
  const { previewTime, duration, thumbnails } = useStore(player.store);
  if (previewTime === null || !duration) return null;
  const image = thumbnailAt(thumbnails, previewTime);
  const scale = image ? PREVIEW_WIDTH / image.width : 1;
  const left = `calc(${HANDLE / 2}px + (100% - ${HANDLE}px) * ${previewTime / duration})`;
  return (
    <div className="timeline-preview" style={{ left }} aria-hidden="true">
      {image && (
        <div className="timeline-frame" style={{ height: image.height * scale }}>
          <div
            style={{
              width: image.width,
              height: image.height,
              transform: `scale(${scale})`,
              background: `url("${image.url}") -${image.x}px -${image.y}px no-repeat`,
            }}
          />
        </div>
      )}
      <span>{formatTime(previewTime)}</span>
    </div>
  );
}

export function Timeline({ player }: { player: Player }) {
  const t = useT();
  const position = useStore(player.store, (state) => state.position);
  const duration = useStore(player.store, (state) => state.duration);
  const isReady = useStore(player.store, (state) => state.isReady);
  const played = duration ? Math.min(100, (position / duration) * 100) : 0;

  const showPreview = ({ clientX, currentTarget }: PointerEvent<HTMLElement>) => {
    if (!isReady || !duration) return;
    const { left, width } = currentTarget.getBoundingClientRect();
    const place = (clientX - left - HANDLE / 2) / (width - HANDLE);
    player.preview.show(Math.min(1, Math.max(0, place)) * duration);
  };

  return (
    <div className="timeline">
      <span>{formatTime(position)}</span>
      <div className="timeline-track">
        <input
          ref={(element) => {
            player.lend('timeline', element);
          }}
          type="range"
          min="0"
          max={duration || 1}
          step="1"
          value={position}
          disabled={!isReady}
          aria-label={t('Video position')}
          style={{ '--played': `${played}%` }}
          onChange={(event) => {
            player.scrub(Number(event.target.value));
          }}
          onPointerMove={showPreview}
          onPointerLeave={player.preview.hide}
        />
        <Preview player={player} />
      </div>
      <span>{formatTime(duration)}</span>
    </div>
  );
}
