import iconUrl from '../../../webos/large-icon.png';
import { TvSelect } from '../../components/TvSelect';
import { currentLanguage, languages, setLanguage, useT } from '../../i18n/i18n';
import { openDialog } from '../dialogs/dialogs';
import { changeMirror, initialize } from './session';
import { mirrorOptions, useSession } from './sessionStore';

/** Shown when the site cannot be reached, with everything that may help. */
export function BootScreen({ error }: { error: string }) {
  const t = useT();
  const mirror = useSession((state) => state.mirror);
  const other = languages.find((item) => item.value !== currentLanguage()) ?? languages[0];
  return (
    <main className="boot-screen" data-focus="area">
      <div className="boot-content" data-focus="list">
        <img className="boot-mark" src={iconUrl} alt="" width="130" height="130" />
        <h1>{t('No connection')}</h1>
        <p role="alert">{error}</p>
        <button
          type="button"
          className="primary"
          data-autofocus
          onClick={() => {
            void initialize();
          }}
        >
          {t('Try connecting again')}
        </button>
        <TvSelect
          className="boot-mirror"
          label={t('Mirror')}
          value={mirror}
          options={mirrorOptions()}
          onChange={(value) => void changeMirror(value)}
        />
        <button
          className="quiet"
          type="button"
          data-nav-id="language-toggle"
          onClick={() => {
            // The error is in the old language, so it is asked for again.
            setLanguage(other.value);
            void initialize();
          }}
        >
          {other.label}
        </button>
        <button
          className="quiet"
          type="button"
          data-nav-id="boot-logout"
          onClick={() => void openDialog('logout')}
        >
          {t('Sign out of your account')}
        </button>
      </div>
    </main>
  );
}
