import { type ReactNode, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api, ApiError } from '../../api/client';
import { useT } from '../../i18n/i18n';
import { errorText } from '../../lib/text';
import { mirrorOptions } from '../session/sessionStore';

type Result = { mirror: string; state: 'busy' | 'works' | 'fails'; text: string };

/** Tries the mirrors one after another: each may first make the TV pass its access check. */
export function MirrorCheck({ children }: { children: ReactNode }) {
  const t = useT();
  const list = useRef<HTMLUListElement>(null);
  const controller = useRef<AbortController>(undefined);
  const [results, setResults] = useState<Result[]>([]);
  useEffect(() => () => controller.current?.abort(), []);

  async function check() {
    if (results.some((item) => item.state === 'busy')) return;
    controller.current = new AbortController();
    const { signal } = controller.current;
    const done: Result[] = [];
    for (const { value: mirror } of mirrorOptions()) {
      flushSync(() => {
        setResults([...done, { mirror, state: 'busy', text: 'Checking…' }]);
      });
      // Nothing in the list takes the focus, so the remote could not scroll down to it.
      list.current?.scrollIntoView({ block: 'nearest' });
      try {
        const { signInRequired } = await api.call('checkMirror', { mirror }, { signal });
        const text = signInRequired ? 'Works after sign-in' : 'Works';
        done.push({ mirror, state: 'works', text });
      } catch (error) {
        if (signal.aborted) return;
        done.push({ mirror, state: 'fails', text: errorText(error) });
        // The mirrors share one block, so the others are left alone.
        if (error instanceof ApiError && error.code === 'ACCESS_DENIED') break;
      }
    }
    setResults(done);
  }

  return (
    <>
      <div className="actions" data-focus="row">
        <button type="button" data-nav-id="settings-check" onClick={() => void check()}>
          {t('Check the mirrors')}
        </button>
        {children}
      </div>
      {results.length > 0 && (
        <ul ref={list} className="mirror-checks" role="status">
          {results.map(({ mirror, state, text }) => (
            <li key={mirror} className={state}>
              <span>{mirror.replace('https://', '')}</span>
              <span>{t(text)}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
