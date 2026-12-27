import { flushSync } from 'react-dom';

/**
 * Resolves once React has put the latest state of the stores on the screen, so that what just
 * appeared can be measured and focused.
 */
export async function afterRender() {
  await Promise.resolve();
  flushSync(() => undefined);
}
