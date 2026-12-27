import { create } from 'zustand';
import uk from '../data/uk.json';

export type Language = 'uk' | 'en';

export const languages: { value: Language; label: string }[] = [
  { value: 'uk', label: 'Українська' },
  { value: 'en', label: 'English' },
];

const STORAGE_KEY = 'rezka.language';

function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'uk' || saved === 'en') return saved;
  } catch {
    // Fall back to the TV language.
  }
  return /^(?:uk|ru|be)\b/i.test(navigator.language) ? 'uk' : 'en';
}

export const useLanguageStore = create<{ language: Language }>(() => ({
  language: initialLanguage(),
}));

export const currentLanguage = () => useLanguageStore.getState().language;

document.documentElement.lang = currentLanguage();

export function setLanguage(language: Language) {
  useLanguageStore.setState({ language });
  document.documentElement.lang = language;
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // The choice still applies until the app is closed.
  }
}

const ukrainian = new Map<string, string>(Object.entries(uk));

/** English source text is the key; unknown text (titles, names) is returned unchanged. */
export function t(text: string, params: Record<string, string | number> = {}): string {
  const template = (currentLanguage() === 'uk' && ukrainian.get(text)) || text;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/** `t` for components: they render again when the language changes. */
export function useT() {
  useLanguageStore();
  return t;
}

/** Messages of the service, which come in English. */
export function serviceText(text: string) {
  const page = /^The site answered the sign-in with an unexpected page: ([\s\S]*)$/.exec(text);
  if (page)
    return t('The site answered the sign-in with an unexpected page: {page}', { page: page[1] });
  const http = /^The server returned HTTP (\d+)\.$/.exec(text);
  return http ? t('The server returned HTTP {status}.', { status: http[1] }) : t(text);
}
