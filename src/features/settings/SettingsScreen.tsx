import { type ReactNode, useState } from 'react';
import type { Preferences } from '../../api/types';
import { TvSelect } from '../../components/TvSelect';
import { languages, setLanguage, useLanguageStore, useT } from '../../i18n/i18n';
import { APP_VERSION, checkForUpdate, RELEASES_PAGE, useAppUpdate } from '../appUpdate/appUpdate';
import {
  CARD_COUNTS,
  preferenceOptions,
  QUALITIES,
  updatePreferences,
  usePreferences,
} from '../preferences/preferences';
import { changeMirror, initialize } from '../session/session';
import { mirrorOptions, useSession } from '../session/sessionStore';
import { MirrorCheck } from './MirrorCheck';

function Group({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={`settings-group ${className ?? ''}`.trim()}
      data-focus="area"
      aria-label={title}
    >
      <h2>{title}</h2>
      {children}
    </section>
  );
}

type Flag = 'translate' | 'backdrop' | 'clock' | 'autoNext' | 'checkUpdates';
function Switch({ label, name }: { label: string; name: Flag }) {
  const t = useT();
  const isOn = usePreferences((state) => state[name]);
  return (
    <TvSelect
      label={label}
      value={Number(isOn)}
      options={[
        { value: 1, label: t('On') },
        { value: 0, label: t('Off') },
      ]}
      onChange={(value) => {
        updatePreferences({ [name]: value === 1 });
      }}
    />
  );
}

function InterfaceGroup() {
  const t = useT();
  const language = useLanguageStore((state) => state.language);
  const cards = usePreferences((state) => state.cards);
  return (
    <Group title={t('Interface')}>
      <TvSelect
        className="language-select"
        label={t('Language')}
        value={language}
        options={languages}
        onChange={setLanguage}
      />
      <Switch label={t('Translate from Russian')} name="translate" />
      <TvSelect
        label={t('Cards per row')}
        value={cards}
        options={CARD_COUNTS.map((value) => ({ value, label: String(value) }))}
        onChange={(value) => {
          updatePreferences({ cards: value });
        }}
      />
      <Switch label={t('Backdrop from posters')} name="backdrop" />
      <Switch label={t('Clock')} name="clock" />
    </Group>
  );
}

function PlaybackGroup() {
  const t = useT();
  const preferences = usePreferences();
  const { quality, seekStep, subtitleSize, subtitlePosition } = preferences;
  const options = preferenceOptions();
  const isOwnQuality = quality !== 'max' && !QUALITIES.includes(quality);
  const qualities = isOwnQuality ? [quality, ...QUALITIES] : QUALITIES;
  const set = (change: Partial<Preferences>) => {
    updatePreferences(change);
  };
  return (
    <Group title={t('Playback')}>
      <TvSelect
        label={t('Default quality')}
        value={quality}
        options={[
          { value: 'max', label: t('Highest available') },
          ...qualities.map((value) => ({ value, label: value })),
        ]}
        onChange={(value) => {
          set({ quality: value });
        }}
      />
      <TvSelect
        label={t('Seek step')}
        value={seekStep}
        options={options.seekStep}
        onChange={(value) => {
          set({ seekStep: value });
        }}
      />
      <Switch label={t('Play the next episode')} name="autoNext" />
      <TvSelect
        label={t('Subtitle size')}
        value={subtitleSize}
        options={options.subtitleSize}
        onChange={(value) => {
          set({ subtitleSize: value });
        }}
      />
      <TvSelect
        label={t('Subtitle position')}
        value={subtitlePosition}
        options={options.subtitlePosition}
        onChange={(value) => {
          set({ subtitlePosition: value });
        }}
      />
    </Group>
  );
}

function ConnectionGroup() {
  const t = useT();
  const mirror = useSession((state) => state.mirror);
  const error = useSession((state) => state.accountError);
  return (
    <Group title={t('Connection')}>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      <TvSelect
        label={t('Mirror')}
        value={mirror}
        options={mirrorOptions()}
        onChange={(value) => void changeMirror(value)}
      />
      <MirrorCheck>
        <button
          type="button"
          data-nav-id="settings-retry"
          onClick={() => {
            void initialize();
          }}
        >
          {t('Try connecting again')}
        </button>
      </MirrorCheck>
    </Group>
  );
}

function AboutGroup() {
  const t = useT();
  const newVersion = useAppUpdate((state) => state.newVersion);
  const [note, setNote] = useState('');
  const [isChecking, setChecking] = useState(false);

  const check = async () => {
    if (isChecking) return;
    setChecking(true);
    setNote('Checking…');
    try {
      const result = await checkForUpdate();
      if (result === 'latest') setNote('You have the latest version.');
      else setNote(result === 'new' ? '' : 'No published version was found.');
    } catch {
      setNote('Could not check for updates. Check your connection.');
    }
    setChecking(false);
  };

  return (
    <Group title={t('About the app')} className="settings-about">
      <p className="app-version">{t('Version {version}', { version: APP_VERSION })}</p>
      {newVersion && (
        <div className="update-available" role="status">
          <strong>{t('Version {version} is available', { version: newVersion })}</strong>
          <p>
            {t(
              'Install it from a computer with webOS Dev Manager, or on the TV with Homebrew Channel. Your sign-in and settings are kept.',
            )}
          </p>
          <p>{RELEASES_PAGE}</p>
        </div>
      )}
      <Switch label={t('Check for updates once a day')} name="checkUpdates" />
      <div className="actions" data-focus="row">
        <button type="button" data-nav-id="settings-update" onClick={() => void check()}>
          {t('Check for updates')}
        </button>
      </div>
      {note && (
        <p className="muted" role="status">
          {t(note)}
        </p>
      )}
    </Group>
  );
}

export function SettingsScreen() {
  const t = useT();
  const isStored = usePreferences((state) => state.isStored);
  return (
    <>
      {!isStored && (
        <p className="error-box" role="alert">
          {t('Could not save the settings on this device.')}
        </p>
      )}
      <div className="settings-screen" data-focus="area">
        <InterfaceGroup />
        <PlaybackGroup />
        <ConnectionGroup />
        <AboutGroup />
      </div>
    </>
  );
}
