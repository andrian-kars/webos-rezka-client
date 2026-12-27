import { create } from 'zustand';

export const APP_VERSION = __APP_VERSION__;
export const RELEASES_PAGE = 'github.com/andrian-kars/webos-rezka-client/releases';
const FEED = 'https://api.github.com/repos/andrian-kars/webos-rezka-client/releases/latest';
const STORAGE_KEY = 'rezka.update';
const DAY_MS = 24 * 60 * 60 * 1000;

/** A published version newer than this one, or an empty string. */
export const useAppUpdate = create(() => ({ newVersion: '' }));

function isNewer(candidate: string) {
  const own = APP_VERSION.split('.').map(Number);
  const other = candidate.split('.').map(Number);
  const index = other.findIndex((part, position) => part !== own[position]);
  return index >= 0 && other[index] > own[index];
}

function remember(version: string) {
  useAppUpdate.setState({ newVersion: isNewer(version) ? version : '' });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version, checkedAt: Date.now() }));
  } catch {
    // Checked again at the next start.
  }
}

/** Asks GitHub for the latest release. Throws when it cannot be reached. */
export async function checkForUpdate(): Promise<'new' | 'latest' | 'unpublished'> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(FEED, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (response.status === 404) {
      remember(APP_VERSION);
      return 'unpublished';
    }
    const release = response.ok ? ((await response.json()) as { tag_name?: unknown }) : {};
    const version = /^v(\d+\.\d+\.\d+)$/.exec(String(release.tag_name))?.[1];
    if (!version) throw new Error('No version');
    remember(version);
    return isNewer(version) ? 'new' : 'latest';
  } finally {
    clearTimeout(timer);
  }
}

/** At most one request a day, and silent when it fails. */
export async function checkDaily() {
  let saved: { version?: unknown; checkedAt?: unknown } = {};
  try {
    saved = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as typeof saved | null) ?? {};
  } catch {
    // Check now.
  }
  const { version } = saved;
  if (typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version) && isNewer(version)) {
    useAppUpdate.setState({ newVersion: version });
  }
  const age = Date.now() - Number(saved.checkedAt);
  if (age >= 0 && age < DAY_MS) return;
  try {
    await checkForUpdate();
  } catch {
    // Tried again at the next start.
  }
}
