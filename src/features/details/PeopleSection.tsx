import type { Details } from '../../api/types';
import { useT } from '../../i18n/i18n';
import { openPerson } from '../person/person';
import { useSite } from '../translation/siteText';
import { creditsOf } from './facts';

export function PeopleSection({ details }: { details: Details }) {
  const t = useT();
  useSite();
  const credits = creditsOf(details);
  if (!credits.length) return null;
  return (
    <section className="shelf detail-people" data-focus="area" role="region" aria-label={t('Cast')}>
      <div className="section-heading">
        <h2>{t('Cast')}</h2>
      </div>
      <div className="poster-row people-row" data-focus="row">
        {credits.map((item) => (
          <button
            key={item.id}
            type="button"
            className="poster-card person-card"
            data-nav-id={`person-${item.id}`}
            aria-label={item.name}
            onClick={() => {
              openPerson(item);
            }}
          >
            <span className="poster-image">
              {item.photo && (
                <img
                  src={item.photo}
                  alt=""
                  width="300"
                  height="450"
                  loading="lazy"
                  decoding="async"
                  onError={(event) => {
                    event.currentTarget.style.display = 'none';
                  }}
                />
              )}
              <span className="poster-fallback" aria-hidden="true">
                {item.name.slice(0, 1)}
              </span>
            </span>
            <span className="poster-title">{item.name}</span>
            <span className="poster-meta">{item.role}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
