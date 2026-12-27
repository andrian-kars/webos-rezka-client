import { create } from 'zustand';

export const noTrailer = { isOpen: false, isLoading: false, isStarted: false, url: '', error: '' };
export const useTrailer = create(() => noTrailer);
