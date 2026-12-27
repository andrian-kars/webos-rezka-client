import { t } from '../i18n/i18n';

/** What went wrong, in words for the viewer. */
export const errorText = (error: unknown) =>
  error instanceof Error ? error.message : t('Could not load the data. Please try again.');

/** Class names, without those that do not apply. */
export const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');

/** The time of day, the same way in both languages. */
export const formatClock = (time: number) =>
  new Date(time).toLocaleTimeString('uk', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
