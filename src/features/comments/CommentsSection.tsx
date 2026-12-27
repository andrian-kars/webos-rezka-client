import { Fragment, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from '../../api/client';
import type { Comment } from '../../api/types';
import { AppIcon } from '../../components/AppIcon';
import { focusItem } from '../../focus';
import { useT } from '../../i18n/i18n';
import { classes, errorText } from '../../lib/text';
import { useSite } from '../translation/siteText';

const LONG_TEXT = 480;
/** A line break takes about as much room as this many letters. */
const LINE_LENGTH = 60;
const MAX_LEVEL = 3;

const isLong = ({ text }: Comment) =>
  text.reduce(
    (length, piece) => length + piece.text.length + LINE_LENGTH * piece.text.split('\n').length,
    0,
  ) > LONG_TEXT;
const hasSpoiler = ({ text }: Comment) => text.some((piece) => piece.spoiler);

function CommentText({ item, isExpanded }: { item: Comment; isExpanded: boolean }) {
  const t = useT();
  const site = useSite();
  return (
    <span className="comment-text">
      {item.text.map((piece, index) => (
        <Fragment key={index}>
          {index > 0 && <br />}
          {piece.spoiler && !isExpanded ? (
            <span className="comment-spoiler">{t('Spoiler')}</span>
          ) : (
            <span className={classes(piece.spoiler && 'comment-spoiler-text')}>
              {site.text(piece.text)}
            </span>
          )}
        </Fragment>
      ))}
    </span>
  );
}

function CommentRow({ item }: { item: Comment }) {
  const t = useT();
  const site = useSite();
  const [isExpanded, setExpanded] = useState(false);
  const canExpand = isLong(item) || hasSpoiler(item);
  const hint = hasSpoiler(item) ? 'Press OK to show the spoiler' : 'Press OK to read in full';
  return (
    <button
      className={classes('comment', isExpanded && 'expanded')}
      type="button"
      style={{ '--level': Math.min(item.level, MAX_LEVEL) }}
      data-nav-id={`comment-${item.id}`}
      aria-expanded={canExpand ? isExpanded : undefined}
      onClick={({ currentTarget }) => {
        flushSync(() => {
          setExpanded(!isExpanded);
        });
        currentTarget.scrollIntoView({ block: 'nearest' });
      }}
    >
      <span className="comment-heading">
        <strong>{item.author || t('Guest')}</strong>
        {item.date && <span>{site.text(item.date)}</span>}
        {!!item.likes && (
          <span className="comment-likes">{t('Likes: {n}', { n: item.likes })}</span>
        )}
      </span>
      <CommentText item={item} isExpanded={isExpanded} />
      {canExpand && !isExpanded && <span className="comment-hint">{t(hint)}</span>}
    </button>
  );
}

type Loaded = { items: Comment[]; page: number; hasMore: boolean };

/** Closed until asked for: comments can give away the story, and each page is a request. */
export function CommentsSection({ id, url, count }: { id: string; url: string; count?: number }) {
  const t = useT();
  const section = useRef<HTMLElement>(null);
  const controller = useRef<AbortController>(undefined);
  const [isOpen, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded>();
  const [isLoading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => controller.current?.abort(), []);

  const find = (selector: string) => section.current?.querySelector<HTMLElement>(selector);

  async function load() {
    if (isLoading) return;
    controller.current = new AbortController();
    const { signal } = controller.current;
    setLoading(true);
    setError('');
    const before = document.activeElement;
    try {
      const page = (loaded?.page ?? 0) + 1;
      const result = await api.call('comments', { id, url, page }, { signal });
      if (signal.aborted) return;
      const known = new Set(loaded?.items.map((item) => item.id));
      const added = result.items.filter((item) => !known.has(item.id));
      flushSync(() => {
        setLoading(false);
        setLoaded({
          items: [...(loaded?.items ?? []), ...added],
          page: result.page,
          hasMore: result.hasMore && added.length > 0,
        });
      });
      // Only when the button that asked for them still has the focus, or is gone.
      const active = document.activeElement;
      if (active !== before && active !== document.body) return;
      const first = added.length ? find(`[data-nav-id="comment-${added[0].id}"]`) : null;
      if (first) focusItem(first);
      else find('.comments-toggle')?.focus({ preventScroll: true });
    } catch (failure) {
      if (signal.aborted) return;
      flushSync(() => {
        setLoading(false);
        setError(errorText(failure));
      });
      if (document.activeElement !== document.body) return;
      find('.pagination-error button,.comments-toggle')?.focus({ preventScroll: true });
    }
  }

  const toggle = () => {
    setOpen(!isOpen);
    if (!isOpen && !loaded) void load();
  };
  const showLabel = count ? t('Show comments ({n})', { n: count }) : t('Show comments');

  return (
    <section
      ref={section}
      className="detail-comments"
      data-focus="area"
      role="region"
      aria-label={t('Comments')}
    >
      <div className="comments-heading">
        <h2>{t('Comments')}</h2>
        <button
          className="comments-toggle"
          type="button"
          data-nav-id="detail-comments"
          aria-expanded={isOpen}
          onClick={toggle}
        >
          <AppIcon name="comments" />
          {isOpen ? t('Hide comments') : showLabel}
        </button>
        {!isOpen && <span className="muted">{t('They can give away the story.')}</span>}
      </div>
      {isOpen && (
        <>
          {loaded?.items.length === 0 && !isLoading && (
            <p className="empty-message" role="status">
              {t('There are no comments yet.')}
            </p>
          )}
          {!!loaded?.items.length && (
            <div className="comment-list" data-focus="list">
              {loaded.items.map((item) => (
                <CommentRow key={item.id} item={item} />
              ))}
            </div>
          )}
          {isLoading && (
            <p className="muted comments-loading" role="status">
              {t('Loading comments…')}
            </p>
          )}
          {error && (
            <div className="pagination-error" role="alert">
              <span>{error}</span>
              <button type="button" onClick={() => void load()}>
                {t('Retry')}
              </button>
            </div>
          )}
          {!error && loaded?.hasMore && (
            <button
              className="quiet comments-more"
              type="button"
              data-nav-id="comments-more"
              onClick={() => void load()}
            >
              {t('More comments')}
            </button>
          )}
        </>
      )}
    </section>
  );
}
