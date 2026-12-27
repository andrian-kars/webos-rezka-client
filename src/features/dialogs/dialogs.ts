import { create } from 'zustand';
import { currentRoute, focusContent } from '../../app/router';
import { activeElement, focusFirst } from '../../focus';
import { afterRender } from '../../lib/afterRender';
import { errorText } from '../../lib/text';
import {
  createList,
  deleteList,
  loadLists,
  renameList,
  selectList,
  setBookmark,
  useBookmarks,
} from '../bookmarks/bookmarks';
import { useDetails } from '../details/detailsStore';
import { interruptPlay } from '../player/session';
import { dropProgressQueue, retrySaves } from '../progress/progress';
import { logout } from '../session/session';
import { onAccountChange } from '../session/sessionStore';

export type DialogKind =
  'bookmark' | 'list-new' | 'list-rename' | 'list-delete' | 'logout' | 'unsent';

type DialogState = {
  kind: DialogKind | null;
  isBusy: boolean;
  error: string;
  /** The list to put the title into. */
  list: string;
  listName: string;
  /** The new list is for a title, whose dialog comes back after it. */
  isListForTitle: boolean;
};
const closed: DialogState = {
  kind: null,
  isBusy: false,
  error: '',
  list: '',
  listName: '',
  isListForTitle: false,
};

export const useDialog = create<DialogState>(() => closed);
const { getState: dialog, setState: setDialog } = useDialog;
/** Goes up when a dialog opens or closes, so that a late answer leaves the next one alone. */
let version = 0;
let origin: HTMLElement | null = null;

function change(next: DialogState) {
  version++;
  interruptPlay();
  setDialog(next);
}
onAccountChange(() => {
  origin = null;
  change(closed);
});

const focusDialog = async () => {
  await afterRender();
  focusFirst(document.querySelector('.modal-backdrop') ?? undefined);
};

export const selectedList = () => {
  const { lists, selected } = useBookmarks.getState();
  return lists.find((list) => list.id === selected);
};

export async function openDialog(kind: DialogKind) {
  origin = activeElement();
  const listName = kind === 'list-rename' ? (selectedList()?.name ?? '') : '';
  change({ ...closed, kind, listName });
  const opened = version;
  if (kind === 'bookmark') {
    await loadLists();
    if (opened !== version) return;
    setDialog({ list: selectedList()?.id ?? useBookmarks.getState().lists.at(0)?.id ?? '' });
  }
  await focusDialog();
}

export async function closeDialog() {
  const { kind } = dialog();
  if (!kind) return;
  change(closed);
  await afterRender();
  if (origin?.isConnected) origin.focus({ preventScroll: true });
  else focusContent();
}

/** Bookmarks opens with the list that was chosen last. */
export function chooseList(list: string) {
  setDialog({ list });
  useBookmarks.setState({ selected: list });
}

/** Between the dialog that adds a title to a list and the one that makes a new list for it. */
export async function switchDialog(kind: 'bookmark' | 'list-new', list = dialog().list) {
  setDialog({ ...closed, kind, list, isListForTitle: kind === 'list-new' });
  await focusDialog();
}

/** Runs what a dialog is for. It stays open, with the reason, when that fails. */
async function perform(work: () => Promise<() => unknown>) {
  if (dialog().isBusy) return;
  const opened = version;
  setDialog({ isBusy: true, error: '' });
  try {
    const finish = await work();
    if (opened === version) {
      setDialog({ isBusy: false });
      await finish();
    }
  } catch (error) {
    if (opened === version) setDialog({ isBusy: false, error: errorText(error) });
  }
}

export function submitListName() {
  const { kind, isListForTitle } = dialog();
  const name = dialog().listName.trim();
  const list = selectedList();
  if (!name) return;
  if (kind === 'list-rename') {
    if (!list) return;
    void perform(async () => {
      await renameList(list.id, name);
      return closeDialog;
    });
    return;
  }
  void perform(async () => {
    const id = await createList(name);
    if (isListForTitle) return () => switchDialog('bookmark', id);
    return async () => {
      await closeDialog();
      await selectList(id);
    };
  });
}

export function confirmDeleteList() {
  const list = selectedList();
  if (!list) return;
  void perform(async () => {
    await deleteList(list);
    return async () => {
      await closeDialog();
      if (currentRoute().name === 'bookmarks') await selectList('');
    };
  });
}

export function changeBookmark(isAdded: boolean) {
  const { details } = useDetails.getState();
  const { list } = dialog();
  if (!details || !list) return;
  void perform(async () => {
    await setBookmark(details.id, list, isAdded);
    return closeDialog;
  });
}

export function confirmLogout() {
  void perform(async () => {
    await logout(() => {
      change(closed);
    });
    return () => undefined;
  });
}

export function sendAgain() {
  retrySaves();
  void closeDialog();
}

export function dropUnsent() {
  dropProgressQueue();
  void closeDialog();
}
