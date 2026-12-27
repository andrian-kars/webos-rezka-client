import { create } from 'zustand';
import type { Status } from '../../api/types';
import mirrorList from '../../data/mirrors.json';
import { t, useT } from '../../i18n/i18n';

type SessionState = {
  status: Status | null;
  mirror: string;
  isInitializing: boolean;
  connectionError: string;
  isSigningIn: boolean;
  /** Goes up with every change of the account or the mirror. */
  accountVersion: number;
  isChangingAccount: boolean;
  accountError: string;
  isAccountLoading: boolean;
};

export const useSession = create<SessionState>(() => ({
  status: null,
  mirror: '',
  isInitializing: true,
  connectionError: '',
  isSigningIn: false,
  accountVersion: 0,
  isChangingAccount: false,
  accountError: '',
  isAccountLoading: false,
}));

export const currentStatus = () => useSession.getState().status;
export const accountVersion = () => useSession.getState().accountVersion;

type Reset = (mirror: string) => void;
const resets = new Set<Reset>();
/** Each feature forgets what belongs to the account when another one signs in. */
export function onAccountChange(reset: Reset) {
  resets.add(reset);
}
export function forgetAccountData(mirror: string) {
  for (const reset of resets) reset(mirror);
}

export function mirrorOptions() {
  return mirrorList.map(({ host, signIn }) => ({
    value: `https://${host}`,
    label: signIn ? t('{mirror} (sign-in needed)', { mirror: host }) : host,
  }));
}

/** The service calls an account without a name "HDRezka user". */
export function useAccountName() {
  const t = useT();
  const name = useSession((state) => state.status?.account?.name);
  return !name || name === 'HDRezka user' ? t('Profile') : name;
}
