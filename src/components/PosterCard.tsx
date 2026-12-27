import { memo, useEffect, useRef, useState } from 'react';
import type { Content, ContinueItem, Progress } from '../api/types';
import { openContent } from '../features/details/open';
import {
  posterFailed,
  siteMeta,
  sitePoster,
  siteTitle,
  useSiteValue,
} from '../features/translation/siteText';
import { useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { startMarquee } from './marquee';

/** A calm colour of its own for each title without a poster, so a row of them does not look broken. */
function fallbackColour(title: string) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  const hue = Math.abs(hash) % 360;
  const [from, to] = [`hsl(${hue},24%,27%)`, `hsl(${(hue + 40) % 360},22%,12%)`];
  return `linear-gradient(160deg,${from},${to})`;
}

function Picture({ src }: { src: string }) {
  const [state, setState] = useState<'loading' | 'loaded' | 'broken'>('loading');
  if (state === 'broken') return null;
  return (
    <img
      className={classes('fade', state === 'loaded' && 'loaded')}
      src={src}
      alt=""
      width="300"
      height="450"
      loading="lazy"
      decoding="async"
      onLoad={() => {
        setState('loaded');
      }}
      onError={(event) => {
        if (!posterFailed(event.currentTarget.src)) setState('broken');
      }}
    />
  );
}

/** Only a rating that came with the list: asking for each title's own costs a request a poster. */
function Rating({ value }: { value: string }) {
  const score = parseFloat(value.replace(',', '.'));
  const tone = score >= 7 ? 'high' : score > 0 && score < 5 ? 'low' : '';
  return (
    <span className={classes('rating', tone)}>
      <span className="rating-value">{value}</span>
    </span>
  );
}

function ProgressLine({ season, episode, position }: Progress) {
  const t = useT();
  const place = season
    ? t('Season {season} · Episode {episode}', { season, episode: episode ?? '' })
    : t('Open');
  const minutes = position === null ? '' : t('{n} min', { n: Math.floor(position / 60) });
  return <span className="poster-meta accent">{[place, minutes].filter(Boolean).join(' · ')}</span>;
}

function MetaLine({ item }: { item: Content }) {
  const t = useT();
  const meta = useSiteValue(() => siteMeta(item.meta));
  const kind = t(item.type === 'series' ? 'TV series' : 'Film');
  const count = item.count === undefined ? '' : t('Titles: {n}', { n: item.count });
  return <span className="poster-meta">{item.type === 'collection' ? count : meta || kind}</span>;
}

type Props = {
  item: Content | ContinueItem;
  /** The list it is in, so that the same title in two lists can be told apart. */
  context: string;
};

export const PosterCard = memo(function PosterCard({ item, context }: Props) {
  const title = useRef<HTMLSpanElement>(null);
  const stopMarquee = useRef<() => void>(undefined);
  const poster = useSiteValue(() => sitePoster(item));
  const name = useSiteValue(() => siteTitle(item));
  const progress = 'progress' in item ? item.progress : undefined;
  const rating = item.type === 'collection' ? undefined : item.rating?.trim();
  const year = /\b(?:19|20)\d\d\b/.exec(item.meta ?? '')?.[0];
  const watched =
    progress && progress.position !== null
      ? Math.min(100, (progress.position / (progress.duration ?? Infinity)) * 100)
      : undefined;

  useEffect(() => () => stopMarquee.current?.(), []);

  return (
    <button
      type="button"
      className="poster-card"
      data-nav-id={`${context}-${item.id}`}
      onClick={() => void openContent(item)}
      onFocus={() => {
        if (title.current) stopMarquee.current = startMarquee(title.current);
      }}
      onBlur={() => stopMarquee.current?.()}
    >
      <span className="poster-image">
        {poster && <Picture key={poster} src={poster} />}
        <span
          className="poster-fallback poster-fallback-title"
          style={{ background: fallbackColour(item.title) }}
          aria-hidden="true"
        >
          <span>{name}</span>
          {year && <small>{year}</small>}
        </span>
        {rating && <Rating value={rating} />}
        {watched !== undefined && (
          <span className="poster-progress">
            <span style={{ width: `${watched}%` }} />
          </span>
        )}
      </span>
      <span ref={title} className="poster-title">
        <span>{name}</span>
      </span>
      {progress ? <ProgressLine {...progress} /> : <MetaLine item={item} />}
    </button>
  );
});
