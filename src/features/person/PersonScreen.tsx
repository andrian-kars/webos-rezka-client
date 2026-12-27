import type { PersonDetails } from '../../api/types';
import { useScreen } from '../../app/request';
import { ErrorBox } from '../../components/ErrorBox';
import { PosterCard } from '../../components/PosterCard';
import { SkeletonView } from '../../components/SkeletonView';
import { currentLanguage, useT } from '../../i18n/i18n';
import { usePreferences } from '../preferences/preferences';
import { useSite } from '../translation/siteText';
import { retryPerson, usePerson } from './person';

function Person({ person }: { person: PersonDetails }) {
  const t = useT();
  const site = useSite();
  const isTranslated = usePreferences((state) => state.translate);
  const isLoading = useScreen((state) => state.isLoading);
  const { id, originalName, photo, facts = [], careers } = person;
  const hasOwnName = isTranslated && currentLanguage() === 'en' && originalName;
  const name = hasOwnName ? originalName : site.text(person.name);
  return (
    <article className="person-detail" data-focus="area" aria-busy={isLoading}>
      <div className="person-hero">
        <div className="person-photo">
          {photo && (
            <img
              src={photo}
              alt={name}
              width="360"
              height="480"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
              }}
            />
          )}
          <span aria-hidden="true">{name.slice(0, 1)}</span>
        </div>
        <div className="person-info">
          <p className="eyebrow">{t('FILMOGRAPHY')}</p>
          <h1>{name}</h1>
          {originalName && originalName !== name && (
            <p className="detail-original-title">{originalName}</p>
          )}
          {facts.length > 0 && (
            <dl className="person-facts">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt>{site.text(fact.label)}</dt>
                  <dd>{site.text(fact.value)}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
      {careers.map(({ role, summary, items }) => (
        <section
          key={role}
          className="shelf person-career"
          data-focus="area"
          role="region"
          aria-label={site.text(role)}
        >
          <div className="section-heading">
            <h2>{site.text(role)}</h2>
            {summary && <span className="career-summary">{site.text(summary)}</span>}
          </div>
          <div className="poster-grid" data-focus="grid">
            {items.map((item) => (
              <PosterCard key={item.id} item={item} context={`career-${id}-${role}`} />
            ))}
          </div>
        </section>
      ))}
    </article>
  );
}

export function PersonScreen() {
  const { isLoading, error } = useScreen();
  const person = usePerson((state) => state.person);
  return (
    <>
      {isLoading && !person && <SkeletonView kind="details" />}
      {error && <ErrorBox text={error} onRetry={retryPerson} />}
      {person && <Person person={person} />}
    </>
  );
}
