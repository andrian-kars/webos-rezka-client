import { api } from '../api/client';
import { SkeletonView } from '../components/SkeletonView';
import { AppDialog } from '../features/dialogs/AppDialog';
import { useDialog } from '../features/dialogs/dialogs';
import { PlayerScreen } from '../features/player/PlayerScreen';
import { usePlayerSession } from '../features/player/session';
import { BootScreen } from '../features/session/BootScreen';
import { useSession } from '../features/session/sessionStore';
import { TrailerWindow } from '../features/trailer/TrailerWindow';
import { useTrailer } from '../features/trailer/trailerStore';
import { useT } from '../i18n/i18n';
import { Shell } from './Shell';

export function App() {
  const t = useT();
  const isInitializing = useSession((state) => state.isInitializing);
  const connectionError = useSession((state) => state.connectionError);
  const player = usePlayerSession((state) => state.player);
  const isTrailerOpen = useTrailer((state) => state.isOpen);
  const dialog = useDialog((state) => state.kind);

  let page = <Shell isCovered={!!player || isTrailerOpen || dialog !== null} />;
  if (isInitializing) page = <SkeletonView kind="boot" />;
  else if (connectionError) page = <BootScreen error={connectionError} />;

  return (
    <>
      {api.mode === 'fixture' && (
        <div className="fixture-banner" role="status">
          {t('TEST MODE · demo data · no real account is used')}
        </div>
      )}
      {page}
      {isTrailerOpen && <TrailerWindow />}
      {dialog && <AppDialog kind={dialog} />}
      {player && <PlayerScreen player={player} />}
    </>
  );
}
