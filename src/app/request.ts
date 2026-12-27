import { create } from 'zustand';

/** Whether the open screen is loading, and what went wrong with it. */
export const useScreen = create(() => ({ isLoading: false, error: '' }));

export type ScreenRequest = {
  signal: AbortSignal;
  /** False once the viewer went elsewhere, so that a late answer is dropped. */
  isCurrent: () => boolean;
};

let controller = new AbortController();

export function currentRequest(): ScreenRequest {
  const { signal } = controller;
  return { signal, isCurrent: () => controller.signal === signal };
}

/** Cancels what the screen was loading. */
export function beginRequest(): ScreenRequest {
  controller.abort();
  controller = new AbortController();
  return currentRequest();
}
