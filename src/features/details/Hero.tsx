import type { Details, Rating } from '../../api/types';
import { useScreen } from '../../app/request';
import { AppIcon } from '../../components/AppIcon';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { classes } from '../../lib/text';
import { openDialog } from '../dialogs/dialogs';
import { play } from '../player/session';
import { offeredVoiceovers } from '../player/voiceovers';
import { useSession } from '../session/sessionStore';
import { openTrailer } from '../trailer/trailer';
import { useTrailer } from '../trailer/trailerStore';
import { posterFailed, useSite } from '../translation/siteText';
import { changeVoiceover } from './details';
import { chosenEpisode, selectionKey, useDetails } from './detailsStore';
import { factsOf } from './facts';

const LONG_DESCRIPTION = 280;

const ratingsOf = ({ ratings = [] }: Details) => ratings.filter((item) => item.score.trim());

function Artwork({ details }: { details: Details }) {
  const site = useSite();
  const title = site.title(details);
  const poster = site.poster(details);
  const hasOwnRating = details.rating?.trim() && !ratingsOf(details).length;
  return (
    <div className="detail-artwork">
      {poster && (
        <img
          key={poster}
          src={poster}
          alt={title}
          width="360"
          height="540"
          onError={({ currentTarget: image }) => {
            if (!posterFailed(image.src)) image.style.display = 'none';
          }}
        />
      )}
      <span className="detail-artwork-fallback" aria-hidden="true">
        {title.slice(0, 1)}
      </span>
      {hasOwnRating && <span className="detail-rating">{details.rating}</span>}
    </div>
  );
}

function RatingItem({ source, score, votes }: Rating) {
  const t = useT();
  const site = useSite();
  return (
    <li>
      <span>{site.text(source)}</span>
      <strong>{score}</strong>
      {votes?.trim() && <small>{t('Votes: {n}', { n: votes })}</small>}
    </li>
  );
}

function Heading({ details }: { details: Details }) {
  const t = useT();
  const site = useSite();
  const title = site.title(details);
  const original = details.originalTitle?.trim();
  const ratings = ratingsOf(details);
  return (
    <div className="detail-heading">
      <div className="detail-title">
        <h1>{title}</h1>
        {original && original !== title && <p className="detail-original-title">{original}</p>}
      </div>
      {ratings.length > 0 && (
        <ul className="detail-ratings" aria-label={t('Ratings')}>
          {ratings.map((rating) => (
            <RatingItem key={rating.source} {...rating} />
          ))}
        </ul>
      )}
    </div>
  );
}

function About({ details }: { details: Details }) {
  const t = useT();
  const site = useSite();
  const summary = useDetails((state) => state.summary);
  const isExpanded = useDetails((state) => state.isDescriptionExpanded);
  const facts = factsOf(details, summary);
  const genres = (details.genres ?? []).map((genre) => genre.trim()).filter(Boolean);
  const { rankings = [], description } = details;
  return (
    <>
      {facts.length > 0 && (
        <dl className="detail-facts">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {rankings.length > 0 && (
        <ul className="detail-rankings" aria-label={t('List rankings')}>
          {rankings.map(({ name, place }) => (
            <li key={`${name}:${place ?? ''}`}>
              {place && <strong>№ {place}</strong>}
              <span>{site.text(name)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="detail-synopsis">
        <p className={classes(isExpanded && 'expanded')}>
          {site.text(description) || t('The source did not provide a description.')}
        </p>
        {description.length > LONG_DESCRIPTION && (
          <button
            type="button"
            className="quiet"
            aria-expanded={isExpanded}
            onClick={() => {
              useDetails.setState({ isDescriptionExpanded: !isExpanded });
            }}
          >
            {t(isExpanded ? 'Collapse description' : 'Full description')}
          </button>
        )}
      </div>
      {genres.length > 0 && (
        <ul className="detail-genres" aria-label={t('Genres')}>
          {genres.map((genre) => (
            <li key={genre}>{site.text(genre)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function Actions({ details }: { details: Details }) {
  const t = useT();
  const isLoading = useScreen((state) => state.isLoading);
  const isStarting = useDetails((state) => state.isStarting);
  const isBookmarked = useDetails((state) => state.isBookmarked);
  const episode = useDetails((state) => chosenEpisode(state)?.episode);
  const canPlay = useDetails((state) => selectionKey(state) !== '');
  const hasAccount = useSession((state) => !!state.status?.account);
  const isTrailerLoading = useTrailer((state) => state.isLoading);
  const watch = episode === undefined ? t('Watch') : t('Watch · episode {n}', { n: episode });
  const bookmark =
    isBookmarked === undefined
      ? t('Bookmarks')
      : isBookmarked
        ? t('Bookmarked')
        : t('Add bookmark');
  return (
    <div className="detail-actions" data-focus="row">
      <button
        type="button"
        className="primary"
        data-nav-id="detail-play"
        data-autofocus
        data-focus-default
        disabled={isLoading || isStarting || !canPlay}
        onClick={() => void play()}
      >
        <AppIcon name="play" />
        {isStarting ? t('Preparing video') : watch}
      </button>
      {hasAccount && (
        <button
          type="button"
          className={classes(isBookmarked && 'bookmarked')}
          data-nav-id="detail-bookmark"
          aria-pressed={isBookmarked}
          onClick={() => void openDialog('bookmark')}
        >
          <AppIcon name="bookmark" />
          {bookmark}
        </button>
      )}
      {details.trailerAvailable && (
        <button
          type="button"
          data-nav-id="detail-trailer"
          disabled={isTrailerLoading || isStarting}
          onClick={() => void openTrailer()}
        >
          <AppIcon name="play" />
          {t('Trailer')}
        </button>
      )}
    </div>
  );
}

function Voiceover({ details }: { details: Details }) {
  const t = useT();
  const site = useSite();
  const isLoading = useScreen((state) => state.isLoading);
  const isStarting = useDetails((state) => state.isStarting);
  const translatorId = useDetails((state) => state.translatorId);
  const options = offeredVoiceovers(details.translators).map(({ id, name }) => ({
    value: id,
    label: name === 'Default voiceover' ? t(name) : site.text(name),
  }));
  return (
    <div className="detail-selectors">
      <TvSelect
        label={t('Voiceover')}
        value={translatorId}
        options={options}
        isDisabled={isLoading || isStarting}
        onChange={changeVoiceover}
      />
    </div>
  );
}

export function Hero({ details }: { details: Details }) {
  const t = useT();
  const isLoading = useScreen((state) => state.isLoading);
  const sourceError = useDetails((state) => state.sourceError);
  const hasNoEpisodes = details.type === 'series' && !details.episodes.length;
  return (
    <div className="detail-hero">
      <Artwork details={details} />
      <div className="detail-info" data-focus="area">
        <Heading details={details} />
        <About details={details} />
        <Actions details={details} />
        <Voiceover details={details} />
        {sourceError && (
          <div className="detail-source-error" role="alert">
            <p>{sourceError}</p>
            <button type="button" onClick={() => void play()}>
              {t('Retry loading the video')}
            </button>
          </div>
        )}
        {hasNoEpisodes && !isLoading && (
          <p className="muted">{t('No episodes are available with this voiceover.')}</p>
        )}
      </div>
    </div>
  );
}
