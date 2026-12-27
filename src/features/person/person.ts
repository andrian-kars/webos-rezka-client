import { create } from 'zustand';
import { api } from '../../api/client';
import type { PersonDetails, PersonSummary } from '../../api/types';
import { beginRequest, type ScreenRequest, useScreen } from '../../app/request';
import { currentRoute, navigate, type Screen } from '../../app/router';
import { errorText } from '../../lib/text';
import { onAccountChange } from '../session/sessionStore';

export const usePerson = create<{ person?: PersonDetails }>(() => ({}));

const forgetPerson = () => {
  usePerson.setState({ person: undefined });
};
onAccountChange(forgetPerson);

export function openPerson({ name, url }: PersonSummary) {
  void navigate({ name: 'person', title: name, url }, forgetPerson);
}

async function loadPerson(request: ScreenRequest) {
  const { url = '' } = currentRoute();
  if (usePerson.getState().person?.url === url) return;
  useScreen.setState({ isLoading: true, error: '' });
  try {
    const person = await api.call('person', { url }, { signal: request.signal });
    if (!request.isCurrent()) return;
    usePerson.setState({ person });
    useScreen.setState({ isLoading: false });
  } catch (error) {
    if (request.isCurrent()) useScreen.setState({ isLoading: false, error: errorText(error) });
  }
}

export const retryPerson = () => void loadPerson(beginRequest());

export const personScreen: Screen = {
  prepare() {
    // Another person's page may still be in place after going back.
    if (usePerson.getState().person?.url !== currentRoute().url) forgetPerson();
  },
  load: loadPerson,
};
