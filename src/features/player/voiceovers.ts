import type { Translator } from '../../api/types';

/**
 * The voiceovers to choose from: the Ukrainian ones and the original. The others are offered only
 * for a title that has no Ukrainian voiceover.
 */
export function offeredVoiceovers(all: Translator[]): Translator[] {
  const ukrainian = all.filter((item) => item.language === 'uk');
  if (!ukrainian.length) return all;
  return [...ukrainian, ...all.filter((item) => item.language === 'original')];
}

/** Without a "~" and the marks after it, which tell apart the cuts of one voiceover. */
const base = (id: string) => id.split('~')[0];

type Choice = {
  /** What the viewer chose last, for any title. */
  preferred?: string;
  /** What this title was watched with. */
  watched?: string;
  /** What the site itself has selected on the page. */
  siteSelected?: string;
};

/** Which of the offered voiceovers a title opens with. */
export function selectVoiceover(
  offered: Translator[],
  { preferred = '', watched = '', siteSelected = '' }: Choice,
): string {
  const isOffered = (id: string) => offered.some((item) => item.id === id);
  if (watched.includes('~') && isOffered(watched)) return watched;
  if (watched) {
    if (isOffered(preferred) && base(preferred) === base(watched)) return preferred;
    if (isOffered(siteSelected) && base(siteSelected) === base(watched)) return siteSelected;
    const same = offered.find((item) => base(item.id) === base(watched));
    if (same) return same.id;
  }
  if (isOffered(preferred)) return preferred;
  // The site opens with whatever it likes, often the original, so a Ukrainian voiceover goes first.
  const ukrainian = offered.filter((item) => item.language === 'uk');
  if (ukrainian.length && !ukrainian.some((item) => item.id === siteSelected))
    return ukrainian[0].id;
  return isOffered(siteSelected) ? siteSelected : (offered[0]?.id ?? '');
}
