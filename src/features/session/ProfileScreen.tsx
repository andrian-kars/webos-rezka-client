import { useState } from 'react';
import type { Account } from '../../api/types';
import { navigate } from '../../app/router';
import { SETTINGS } from '../../app/routes';
import { SkeletonView } from '../../components/SkeletonView';
import { useT } from '../../i18n/i18n';
import { openDialog } from '../dialogs/dialogs';
import { login } from './session';
import { useAccountName, useSession } from './sessionStore';

function LoginForm() {
  const t = useT();
  const isBusy = useSession((state) => state.isSigningIn);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form
      className="login-form"
      data-focus="list"
      onSubmit={(event) => {
        event.preventDefault();
        void login(username, password).then(() => {
          setPassword('');
        });
      }}
    >
      <label>
        {t('Username or email')}
        <input
          value={username}
          autoComplete="username"
          placeholder={t('Your username')}
          autoCapitalize="none"
          spellCheck="false"
          data-autofocus
          disabled={isBusy}
          onChange={(event) => {
            setUsername(event.target.value);
          }}
        />
      </label>
      <label>
        {t('Password')}
        <input
          value={password}
          type="password"
          autoComplete="current-password"
          placeholder={t('Account password')}
          disabled={isBusy}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
      </label>
      <button
        className="primary full-width"
        type="submit"
        disabled={isBusy || !username.trim() || !password}
      >
        {t(isBusy ? 'Checking your account…' : 'Sign in')}
      </button>
    </form>
  );
}

function GuestProfile() {
  const t = useT();
  const error = useSession((state) => state.accountError);
  const isRequired = useSession((state) => state.status?.signInRequired);
  return (
    <section className="login-panel guest-profile" data-focus="area">
      <p className="eyebrow">{t('WELCOME')}</p>
      <h2>{t('Account sign-in')}</h2>
      <p className="muted">
        {isRequired
          ? t('This mirror opens only after you sign in. Use the email of your HDRezka account.')
          : t('Use your existing HDRezka account.')}
      </p>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <LoginForm />
      {isRequired && (
        <button
          className="quiet"
          type="button"
          data-nav-id="profile-mirror"
          onClick={() => void navigate(SETTINGS)}
        >
          {t('Use another mirror')}
        </button>
      )}
      <p className="fine-print">
        {t('Your password is used to sign in and is not saved by the app.')}
      </p>
    </section>
  );
}

function AccountProfile({ account }: { account: Account }) {
  const t = useT();
  const name = useAccountName();
  const error = useSession((state) => state.accountError);
  const { premium, premiumDays } = account;
  const tier = premium === null ? t('Account') : premium ? 'Premium' : t('HDRezka account');
  return (
    <section className="profile-panel" aria-label={t('HDRezka profile')}>
      <span className="profile-avatar" aria-hidden="true">
        {name.slice(0, 1).toUpperCase()}
      </span>
      <div className="profile-copy">
        <p className="profile-label">{t('HDRezka profile')}</p>
        <h2>{name}</h2>
        <p className="account-tier">
          {tier}
          {premium && premiumDays !== undefined && (
            <span> · {t('Days: {n}', { n: premiumDays })}</span>
          )}
        </p>
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="profile-logout" onClick={() => void openDialog('logout')}>
        {t('Sign out of your account')}
      </button>
    </section>
  );
}

export function ProfileScreen() {
  const account = useSession((state) => state.status?.account);
  const isLoading = useSession((state) => state.isAccountLoading);
  if (!account) return <GuestProfile />;
  return isLoading ? <SkeletonView kind="profile" /> : <AccountProfile account={account} />;
}
