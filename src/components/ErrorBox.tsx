import { useT } from '../i18n/i18n';

type Props = { text: string; retryLabel?: string; onRetry: () => void };

/** Takes the place of what could not be loaded. */
export function ErrorBox({ text, retryLabel, onRetry }: Props) {
  const t = useT();
  return (
    <div className="error-box" role="alert">
      <p>{text}</p>
      <button type="button" onClick={onRetry}>
        {retryLabel ?? t('Retry')}
      </button>
    </div>
  );
}
