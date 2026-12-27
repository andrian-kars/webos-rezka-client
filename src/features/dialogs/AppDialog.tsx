import type { ReactNode } from 'react';
import { TvSelect } from '../../components/TvSelect';
import { useT } from '../../i18n/i18n';
import { useBookmarks } from '../bookmarks/bookmarks';
import { useProgressSync } from '../progress/progress';
import {
  changeBookmark,
  closeDialog,
  confirmDeleteList,
  chooseList,
  confirmLogout,
  type DialogKind,
  dropUnsent,
  selectedList,
  sendAgain,
  submitListName,
  switchDialog,
  useDialog,
} from './dialogs';

type ActionProps = {
  children: ReactNode;
  isPrimary?: boolean;
  isDisabled?: boolean;
  onPress: () => void;
};
function Action({ children, isPrimary, isDisabled, onPress }: ActionProps) {
  const isBusy = useDialog((state) => state.isBusy);
  return (
    <button
      type="button"
      className={isPrimary ? 'primary' : undefined}
      disabled={isBusy || isDisabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}
const Actions = ({ children }: { children: ReactNode }) => (
  <div className="actions" data-focus="row">
    {children}
  </div>
);
const close = () => void closeDialog();

function BookmarkDialog() {
  const t = useT();
  const { list, isBusy } = useDialog();
  const { lists, listsError } = useBookmarks();
  return (
    <>
      <p className="eyebrow">{t('ACCOUNT LISTS')}</p>
      <h2 id="modal-title">{t('My bookmarks')}</h2>
      <TvSelect
        label={t('Choose a list')}
        value={list}
        isDisabled={isBusy}
        options={lists.map(({ id, name }) => ({ value: id, label: name }))}
        onChange={(value) => {
          chooseList(value);
        }}
      />
      {listsError && <p className="error-text">{listsError}</p>}
      {!lists.length && !listsError && (
        <p className="muted">
          {t('You have no bookmark lists yet. Create one to add titles to it.')}
        </p>
      )}
      <Actions>
        <Action
          isPrimary
          isDisabled={!list}
          onPress={() => {
            changeBookmark(true);
          }}
        >
          {t('Add')}
        </Action>
        <Action
          isDisabled={!list}
          onPress={() => {
            changeBookmark(false);
          }}
        >
          {t('Remove from list')}
        </Action>
        <Action onPress={() => void switchDialog('list-new')}>{t('New list')}</Action>
        <Action onPress={close}>{t('Close')}</Action>
      </Actions>
    </>
  );
}

function ListNameDialog() {
  const t = useT();
  const { kind, listName, isBusy, isListForTitle } = useDialog();
  const isNew = kind === 'list-new';
  return (
    <>
      <h2 id="modal-title">{t(isNew ? 'New list' : 'Rename the list')}</h2>
      <form
        className="list-form"
        data-focus="area"
        onSubmit={(event) => {
          event.preventDefault();
          submitListName();
        }}
      >
        <label>
          {t('List name')}
          <input
            value={listName}
            data-autofocus
            maxLength={60}
            autoComplete="off"
            disabled={isBusy}
            onChange={(event) => {
              useDialog.setState({ listName: event.target.value });
            }}
          />
        </label>
        <Actions>
          <button className="primary" type="submit" disabled={isBusy || !listName.trim()}>
            {t(isNew ? 'Create' : 'Save')}
          </button>
          <Action
            onPress={() => {
              if (isListForTitle) void switchDialog('bookmark');
              else close();
            }}
          >
            {t('Cancel')}
          </Action>
        </Actions>
      </form>
    </>
  );
}

function DeleteListDialog() {
  const t = useT();
  useBookmarks();
  const list = selectedList();
  const text = list?.count
    ? t(
        'The list and its bookmarks ({n}) will be deleted from your HDRezka account. This cannot be undone.',
        { n: list.count },
      )
    : t('The list will be deleted from your HDRezka account. This cannot be undone.');
  return (
    <>
      <h2 id="modal-title">{t('Delete the list “{name}”?', { name: list?.name ?? '' })}</h2>
      <p className="muted">{text}</p>
      <Actions>
        <Action isPrimary onPress={close}>
          {t('Keep the list')}
        </Action>
        <Action onPress={confirmDeleteList}>{t('Delete list')}</Action>
      </Actions>
    </>
  );
}

function LogoutDialog() {
  const t = useT();
  return (
    <>
      <h2 id="modal-title">{t('Sign out of your account?')}</h2>
      <p className="muted">
        {t('Your bookmarks and watch history will be available after you sign in again.')}
      </p>
      <Actions>
        <Action isPrimary onPress={close}>
          {t('Stay')}
        </Action>
        <Action onPress={confirmLogout}>{t('Sign out')}</Action>
      </Actions>
    </>
  );
}

function UnsentDialog() {
  const t = useT();
  const { count, error } = useProgressSync();
  return (
    <>
      <p className="eyebrow">{t('UNSAVED PROGRESS')}</p>
      <h2 id="modal-title">{t('Choose the current position')}</h2>
      <p>
        {t('Items left on this device: {n}. They have not been written to local storage yet.', {
          n: count,
        })}
      </p>
      <p className="muted">
        {t(
          'Sending again also updates the selected episode on HDRezka. If you have since watched on another device, keep its newer episode and delete this queue.',
        )}
      </p>
      {error && <p className="error-text">{error}</p>}
      <Actions>
        <Action isPrimary onPress={sendAgain}>
          {t('Save again')}
        </Action>
        <Action onPress={dropUnsent}>{t('Delete the queue only')}</Action>
        <Action onPress={close}>{t('Decide later')}</Action>
      </Actions>
    </>
  );
}

const contents: Record<DialogKind, () => ReactNode> = {
  bookmark: BookmarkDialog,
  'list-new': ListNameDialog,
  'list-rename': ListNameDialog,
  'list-delete': DeleteListDialog,
  logout: LogoutDialog,
  unsent: UnsentDialog,
};

export function AppDialog({ kind }: { kind: DialogKind }) {
  const t = useT();
  const { error, isBusy } = useDialog();
  const Content = contents[kind];
  return (
    <div className="modal-backdrop" data-focus-scope>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <Content />
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {isBusy && <p role="status">{t('Working…')}</p>}
      </section>
    </div>
  );
}
