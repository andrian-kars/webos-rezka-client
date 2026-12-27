import type { Details, FranchisePart } from '../../api/types';
import { useT } from '../../i18n/i18n';
import { classes } from '../../lib/text';
import { useSite } from '../translation/siteText';
import { PARTS_SHOWN, toggleParts } from './details';
import { useDetails } from './detailsStore';
import { openContent } from './open';

function Part({ item }: { item: FranchisePart }) {
  const t = useT();
  const site = useSite();
  const { id, order, current: isCurrent, rating } = item;
  const title = site.title(item);
  // The site writes "2019 год".
  const year = item.year?.replace(/\s*год.*$/iu, '') || t('Year unknown');
  const score = rating ? `, ${t('Kinopoisk')} ${rating}` : '';
  const note = isCurrent ? t(', current part') : '';
  return (
    <button
      type="button"
      className={classes('franchise-row', isCurrent && 'current')}
      data-nav-id={isCurrent ? undefined : `part-${id}`}
      disabled={isCurrent}
      aria-label={`${order}. ${title}, ${year}${score}${note}`}
      onClick={() => void openContent(item)}
    >
      <span className="part-order">{String(order).padStart(2, '0')}</span>
      <span className="part-copy">
        <strong className="franchise-title">{title}</strong>
        <small>{year}</small>
      </span>
      <span className="franchise-rating">
        {rating && (
          <span className="franchise-rating-main">
            {t('Kinopoisk')} <strong>{rating}</strong>
          </span>
        )}
      </span>
      {isCurrent && <span className="part-current">{t('Now')}</span>}
    </button>
  );
}

export function PartsSection({ details }: { details: Details }) {
  const t = useT();
  const site = useSite();
  const isExpanded = useDetails((state) => state.arePartsExpanded);
  const { parts = [], franchiseTitle } = details;
  if (!parts.length) return null;
  const title = site.text(franchiseTitle) || t('All parts');
  const shown = isExpanded ? parts : parts.slice(0, PARTS_SHOWN);
  return (
    <section className="shelf detail-parts" data-focus="area" role="region" aria-label={title}>
      <div className="section-heading">
        <h2>{title}</h2>
      </div>
      <div className="franchise-list" data-focus="list" role="list">
        {shown.map((item) => (
          <Part key={`${item.id}:${item.order}`} item={item} />
        ))}
      </div>
      {parts.length > PARTS_SHOWN && (
        <button
          className="quiet franchise-toggle"
          type="button"
          aria-expanded={isExpanded}
          onClick={(event) => void toggleParts(event.currentTarget)}
        >
          {t(isExpanded ? 'Collapse' : 'Expand')}
        </button>
      )}
    </section>
  );
}
