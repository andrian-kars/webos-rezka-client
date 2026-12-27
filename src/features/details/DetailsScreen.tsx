import type { Details } from '../../api/types';
import { useScreen } from '../../app/request';
import { ErrorBox } from '../../components/ErrorBox';
import { SkeletonView } from '../../components/SkeletonView';
import { CommentsSection } from '../comments/CommentsSection';
import { retryDetails } from './details';
import { useDetails } from './detailsStore';
import { EpisodesSection } from './EpisodesSection';
import { Hero } from './Hero';
import { PartsSection } from './PartsSection';
import { PeopleSection } from './PeopleSection';
import { ScheduleSection } from './ScheduleSection';

function TitlePage({ details }: { details: Details }) {
  const isLoading = useScreen((state) => state.isLoading);
  const isSeries = details.type === 'series';
  return (
    <article className="title-detail" data-focus="area" aria-busy={isLoading}>
      <Hero details={details} />
      {isSeries && <EpisodesSection details={details} />}
      {isSeries && <ScheduleSection details={details} />}
      <PartsSection details={details} />
      <PeopleSection details={details} />
      <CommentsSection
        key={details.url}
        id={details.id}
        url={details.url}
        count={details.comments}
      />
    </article>
  );
}

export function DetailsScreen() {
  const { isLoading, error } = useScreen();
  const details = useDetails((state) => state.details);
  return (
    <>
      {isLoading && !details && <SkeletonView kind="details" />}
      {error && <ErrorBox text={error} onRetry={retryDetails} />}
      {details && <TitlePage details={details} />}
    </>
  );
}
