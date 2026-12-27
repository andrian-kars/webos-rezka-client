import type { Content, Details, PersonSummary, ScheduleEpisode } from '../../api/types';
import { t } from '../../i18n/i18n';
import { siteText } from '../translation/siteText';

const isPresent = (value: string | undefined): value is string => !!value;

export type Credit = PersonSummary & { role: string };

/** Actors, then directors. Someone who is both is listed once, with both roles. */
export function creditsOf({ actors = [], directors = [] }: Details): Credit[] {
  const people = new Map<string, PersonSummary & { roles: string[] }>();
  const add = (items: PersonSummary[], role: string) => {
    for (const item of items) {
      const known = people.get(item.id);
      if (!known) people.set(item.id, { ...item, name: siteText(item.name), roles: [role] });
      else if (!known.roles.includes(role)) known.roles.push(role);
    }
  };
  add(actors, t('Actor'));
  add(directors, t('Director'));
  return [...people.values()].map(({ roles, ...item }) => ({ ...item, role: roles.join(' · ') }));
}

const ENDED =
  /(?:^|[(,;·])\s*(?:(?:сериал|проект)\s+)?заверш[её]н(?:\s*\(все серии\))?\s*(?:$|[),;·])/i;
const YEARS = /((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|\.{3}|…)/;

/** When a series ran and whether it goes on, from what its page and its list say. */
function runOf(details: Details, summary?: Content) {
  if (details.type !== 'series') return { years: '', state: '' };
  const fields = [details.status, details.meta, summary?.status, summary?.meta].filter(isPresent);
  const [, from, to] = YEARS.exec(fields.join(' ')) ?? [];
  const isOpen = to === '...' || to === '…';
  const isOngoing = isOpen || details.status === 'Выходит' || summary?.status === 'Выходит';
  const isEnded = fields.some((text) => ENDED.test(text));
  return {
    years: from ? `${from}–${isOpen ? '…' : to}` : '',
    state: isEnded ? t('Ended') : isOngoing ? t('Ongoing') : '',
  };
}

export function factsOf(details: Details, summary?: Content) {
  const run = runOf(details, summary?.url === details.url ? summary : undefined);
  const premiere = siteText(details.releaseDate);
  const facts: [string, string | undefined][] = [
    [details.releaseDate?.trim() ? t('Premiere') : t('Year'), premiere || details.year],
    [t('Years aired'), run.years],
    [t('Status'), run.state],
    [t('Countries'), details.countries?.map(siteText).filter(Boolean).join(', ')],
    [t('Duration'), siteText(details.duration)],
    [t('Age rating'), siteText(details.ageRating)],
  ];
  return facts.flatMap(([label, value]) => (value ? [{ label, value }] : []));
}

/** What comes next goes first, then what was released, the latest at the top. */
export function orderSchedule(items: ScheduleEpisode[]) {
  const upcoming = items.filter((item) => item.state === 'upcoming');
  const aired = items.filter((item) => item.state === 'aired');
  return [
    ...upcoming.sort((a, b) => a.episode - b.episode),
    ...aired.sort((a, b) => b.episode - a.episode),
  ];
}
