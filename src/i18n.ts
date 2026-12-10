import { ref } from 'vue';
import uk from './uk.json';

export type Language = 'uk' | 'en';
export const languages: { value: Language; label: string }[] = [{ value: 'uk', label: 'Українська' }, { value: 'en', label: 'English' }];
const storageKey = 'rezka.language';

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'uk' || saved === 'en') return saved;
  } catch { /* Fall back to the TV language. */ }
  return /^(?:uk|ru|be)\b/i.test(navigator.language) ? 'uk' : 'en';
}

export const language = ref<Language>(initialLanguage());
document.documentElement.lang = language.value;

export function setLanguage(value: Language) {
  language.value = value;
  document.documentElement.lang = value;
  try { localStorage.setItem(storageKey, value); } catch { /* The choice still applies until the app is closed. */ }
}

const ukrainian = new Map<string, string>(Object.entries(uk));
/** English source text is the key; unknown text (titles, names) is returned unchanged. */
export function t(text: string, params: Record<string, string | number> = {}): string {
  const template = language.value === 'uk' && ukrainian.get(text) || text;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match);
}

// Fixed values that the service takes from the site in Russian.
const siteTerms = new Map([['Кинопоиск', 'Kinopoisk']]);
export const siteText = (text: string) => t(siteTerms.get(text) || text);

export function serviceText(text: string) {
  const http = text.match(/^The server returned HTTP (\d+)\.$/);
  const page = text.match(/^The site answered the sign-in with an unexpected page: ([\s\S]*)$/);
  if (page) return t('The site answered the sign-in with an unexpected page: {page}', { page: page[1]! });
  return http ? t('The server returned HTTP {status}.', { status: http[1]! }) : t(text);
}
