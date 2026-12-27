import { AppIcon } from '../../components/AppIcon';
import { useT } from '../../i18n/i18n';
import { useDetails } from '../details/detailsStore';
import { useSite } from '../translation/siteText';
import { closeTrailer, startTrailer } from './trailer';
import { useTrailer } from './trailerStore';

function TrailerFrame({ title }: { title: string }) {
  const t = useT();
  const { url, isStarted, isLoading, error } = useTrailer();
  if (url && isStarted) {
    return (
      <iframe
        src={url}
        title={title}
        tabIndex={-1}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    );
  }
  if (url) {
    return (
      <div className="trailer-ready">
        <button
          data-nav-id="trailer-start"
          className="primary"
          type="button"
          onClick={() => void startTrailer()}
        >
          <AppIcon name="play" />
          {t('Play trailer')}
        </button>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className="trailer-loading" role="status">
        <span className="skeleton-block" />
        <p>{t('Loading trailer')}</p>
      </div>
    );
  }
  return (
    <div className="trailer-error" role="alert">
      <p>{error || t('The trailer is unavailable right now.')}</p>
    </div>
  );
}

export function TrailerWindow() {
  const t = useT();
  const site = useSite();
  const details = useDetails((state) => state.details);
  const title = t('Trailer · {title}', { title: details ? site.title(details) : '' });
  return (
    <div className="modal-backdrop trailer-backdrop" data-focus-scope>
      <section className="trailer-dialog" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <div>
            <p className="eyebrow">{t('TRAILER')}</p>
            <h2>{title}</h2>
          </div>
          <button
            data-autofocus
            data-nav-id="trailer-close"
            type="button"
            aria-label={t('Close trailer')}
            onClick={() => void closeTrailer()}
          >
            <AppIcon name="close" />
          </button>
        </header>
        <div className="trailer-frame">
          <TrailerFrame title={title} />
        </div>
      </section>
    </div>
  );
}
