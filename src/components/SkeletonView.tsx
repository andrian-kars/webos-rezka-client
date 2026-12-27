import iconUrl from '../../webos/large-icon.png';
import { classes } from '../lib/text';

type Kind = 'boot' | 'list' | 'shelves' | 'grid' | 'details' | 'profile';

const Block = ({ className }: { className?: string }) => (
  <div className={classes('skeleton-block', className)} />
);
const times = (count: number) => Array.from({ length: count }, (_, index) => index);

const Cards = ({ count }: { count: number }) =>
  times(count).map((index) => (
    <div key={index} className="skeleton-card">
      <Block className="poster-image" />
      <Block className="poster-title skeleton-line" />
      <Block className="poster-meta skeleton-line skeleton-short" />
    </div>
  ));

const DetailsShape = () => (
  <div className="detail-hero">
    <Block className="detail-artwork" />
    <div className="detail-info">
      <Block className="skeleton-title" />
      <Block className="detail-metadata skeleton-line skeleton-short" />
      <div className="detail-synopsis">
        {times(4).map((index) => (
          <Block key={index} className="skeleton-line skeleton-copy" />
        ))}
      </div>
      <div className="detail-actions">
        <Block className="skeleton-action" />
      </div>
      <div className="detail-selectors">
        <div>
          <Block className="skeleton-line skeleton-short" />
          <Block className="skeleton-select" />
        </div>
      </div>
    </div>
  </div>
);

const ProfileShape = () => (
  <div className="profile-panel">
    <Block className="profile-avatar" />
    <div className="profile-copy">
      <Block className="profile-label skeleton-line skeleton-short" />
      <Block className="skeleton-heading" />
      <Block className="account-tier skeleton-line skeleton-short" />
    </div>
    <Block className="profile-logout skeleton-action" />
  </div>
);

function shapeOf(kind: Kind, count?: number) {
  switch (kind) {
    case 'boot':
      return (
        <div className="boot-content">
          <img className="boot-mark" src={iconUrl} alt="" width="130" height="130" />
          <Block className="skeleton-line" />
          <Block className="skeleton-line skeleton-short" />
        </div>
      );
    case 'shelves':
      return (
        <div className="poster-row">
          <Cards count={count ?? 6} />
        </div>
      );
    case 'grid':
      return (
        <div className="poster-grid">
          <Cards count={count ?? 10} />
        </div>
      );
    case 'list':
      return (
        <div className="update-list">
          {times(count ?? 8).map((index) => (
            <div key={index} className="update-row">
              <Block className="skeleton-line" />
            </div>
          ))}
        </div>
      );
    case 'details':
      return <DetailsShape />;
    case 'profile':
      return <ProfileShape />;
  }
}

/** The shape of what is being loaded, so that nothing jumps when it comes. */
export function SkeletonView({ kind, count }: { kind: Kind; count?: number }) {
  return (
    <div
      data-skeleton={kind}
      className={classes(kind === 'boot' && 'boot-screen')}
      aria-hidden="true"
    >
      {shapeOf(kind, count)}
    </div>
  );
}
