import { useState } from 'react';
import { AppIcon, type IconName } from '../components/AppIcon';
import { ClockText } from '../components/ClockText';
import { useAppUpdate } from '../features/appUpdate/appUpdate';
import { openBookmarks } from '../features/bookmarks/bookmarks';
import { categories } from '../features/browse/categories';
import { openDialog } from '../features/dialogs/dialogs';
import { usePreferences } from '../features/preferences/preferences';
import { retryEpisodeSync, useProgressSync } from '../features/progress/progress';
import { useAccountName, useSession } from '../features/session/sessionStore';
import { useT } from '../i18n/i18n';
import { classes } from '../lib/text';
import { navigate, useRouter } from './router';
import { HOME, PROFILE, type Route, SETTINGS } from './routes';

type ItemProps = { id: string; icon: IconName; label: string; isActive: boolean; badge?: string };

function MenuItem({
  id,
  icon,
  label,
  isActive,
  badge,
  ...rest
}: ItemProps & { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      data-nav-id={`nav-${id}`}
      className={classes(isActive && 'active')}
      {...rest}
    >
      <AppIcon name={icon} />
      <span className="nav-text">{label}</span>
      {badge && (
        <span
          className="nav-badge"
          aria-label={t('Version {version} is available', { version: badge })}
        >
          {badge}
        </span>
      )}
    </button>
  );
}

function Menu() {
  const t = useT();
  const route = useRouter((state) => state.route);
  const hasAccount = useSession((state) => !!state.status?.account);
  const newVersion = useAppUpdate((state) => state.newVersion);
  const open = (target: Route) => () => void navigate(target);
  const { name, category, collection } = route;
  return (
    <nav aria-label={t('Main menu')} data-focus="list">
      <MenuItem
        id="home"
        icon="home"
        label={t('Home')}
        isActive={name === 'home'}
        onClick={open(HOME)}
      />
      <MenuItem
        id="search"
        icon="search"
        label={t('Search')}
        isActive={name === 'search'}
        onClick={open({ name: 'search', title: 'Search' })}
      />
      {hasAccount && (
        <MenuItem
          id="bookmarks"
          icon="bookmark"
          label={t('Bookmarks')}
          isActive={name === 'bookmarks'}
          onClick={() => void openBookmarks()}
        />
      )}
      <MenuItem
        id="updates"
        icon="calendar"
        label={t('New episodes')}
        isActive={name === 'updates'}
        onClick={open({ name: 'updates', title: 'New episodes' })}
      />
      <span className="nav-label">{t('CATALOG')}</span>
      {categories.map(({ id, label, icon }) => (
        <MenuItem
          key={id}
          id={id}
          icon={icon}
          label={t(label)}
          isActive={category === id}
          onClick={open({ name: 'catalog', title: label, category: id })}
        />
      ))}
      <MenuItem
        id="collections"
        icon="collections"
        label={t('Collections')}
        isActive={name === 'collections' || !!collection}
        onClick={open({ name: 'collections', title: 'Collections' })}
      />
      <MenuItem
        id="settings"
        icon="settings"
        label={t('Settings')}
        isActive={name === 'settings'}
        badge={newVersion}
        onClick={open(SETTINGS)}
      />
    </nav>
  );
}

function SaveRetry() {
  const t = useT();
  const { status, count, episodeError } = useProgressSync();
  if (status !== 'failed' && !episodeError) return null;
  const isFailed = status === 'failed';
  const label = isFailed ? t('Check saved progress') : t('Sync the episode again');
  return (
    <button
      type="button"
      className="save-retry-icon"
      aria-label={label}
      title={label}
      disabled={!isFailed && count > 0}
      onClick={() => {
        if (isFailed) void openDialog('unsent');
        else retryEpisodeSync();
      }}
    >
      <AppIcon name="refresh" />
    </button>
  );
}

function AccountEntry() {
  const t = useT();
  const account = useSession((state) => state.status?.account);
  const name = useAccountName();
  const isActive = useRouter((state) => state.route.name === 'profile');
  const groupLabel = account
    ? t('Account profile: {name}', { name: account.name })
    : t('Guest profile');
  const label = account ? t('Account profile: {name}', { name }) : t('Profile, sign in');
  return (
    <div className="sidebar-account" data-focus="list" role="group" aria-label={groupLabel}>
      <button
        type="button"
        className={classes('profile-entry', isActive && 'active')}
        data-nav-id="nav-profile"
        aria-label={label}
        onClick={() => void navigate(PROFILE)}
      >
        <span className="avatar" aria-hidden="true">
          {account ? name.slice(0, 1).toUpperCase() : '○'}
        </span>
        <span className="profile-summary">
          <strong>{t('Profile')}</strong>
          <small>{account ? name : t('Sign in to your account')}</small>
        </span>
      </button>
      {account && <SaveRetry />}
    </div>
  );
}

/** The menu: only icons while you browse, and it opens over the page when it has the focus. */
export function Sidebar() {
  const hasClock = usePreferences((state) => state.clock);
  // After a click with the pointer it folds away, even though the pointer still rests on it.
  const [isResting, setResting] = useState(false);
  return (
    <aside
      className={classes('sidebar', isResting && 'resting')}
      data-focus="list"
      data-focus-edge
      onClick={() => {
        setResting(true);
      }}
      onPointerLeave={() => {
        setResting(false);
      }}
    >
      <div className="wordmark">
        <span className="brand-mark">r</span>
        <span className="wordmark-text">rezka</span>
      </div>
      <Menu />
      <div className="sidebar-footer" data-focus="list">
        {hasClock && <ClockText />}
        <AccountEntry />
      </div>
    </aside>
  );
}
