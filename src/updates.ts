import { ref } from 'vue'

export const appVersion = __APP_VERSION__
export const releasesPage = 'github.com/andrian-kars/webos-rezka-client/releases'
const feed = 'https://api.github.com/repos/andrian-kars/webos-rezka-client/releases/latest'
const storageKey = 'rezka.update'
const day = 24 * 60 * 60 * 1000

/** A published version newer than this one, or an empty string. */
export const newVersion = ref('')

function newer(candidate: string) {
  const own = appVersion.split('.').map(Number), other = candidate.split('.').map(Number)
  const index = other.findIndex((part, position) => part !== own[position])
  return index >= 0 && other[index]! > own[index]!
}

function remember(version: string) {
  newVersion.value = newer(version) ? version : ''
  try { localStorage.setItem(storageKey, JSON.stringify({ version, checkedAt: Date.now() })) } catch { /* Checked again at the next start. */ }
}

/** Asks GitHub for the latest release. Throws when it cannot be reached. */
export async function checkForUpdate(): Promise<'new' | 'latest' | 'unpublished'> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15000)
  try {
    const response = await fetch(feed, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (response.status === 404) { remember(appVersion); return 'unpublished' }
    const version = response.ok ? String((await response.json()).tag_name).match(/^v(\d+\.\d+\.\d+)$/)?.[1] : undefined
    if (!version) throw new Error('No version')
    remember(version)
    return newVersion.value ? 'new' : 'latest'
  } finally { clearTimeout(timer) }
}

/** At most one request a day, and silent when it fails. */
export async function checkDaily() {
  let saved: { version?: unknown; checkedAt?: unknown } = {}
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}') || {} } catch { /* Check now. */ }
  if (typeof saved.version === 'string' && /^\d+\.\d+\.\d+$/.test(saved.version) && newer(saved.version)) newVersion.value = saved.version
  const age = Date.now() - Number(saved.checkedAt)
  if (age >= 0 && age < day) return
  try { await checkForUpdate() } catch { /* Tried again at the next start. */ }
}
