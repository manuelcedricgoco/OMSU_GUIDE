import { useSyncExternalStore } from 'react';

/*
 * On Render's free plan the API sleeps after 15 minutes without visitors, and
 * the next request waits about a minute while it starts again. A request that
 * is still waiting after a few seconds shows a notice, so visitors know the
 * page is not broken.
 */
export const SLOW_AFTER_MS = 5000;

let slow = 0;
const listeners = new Set();

function tell() {
  for (const listener of listeners) listener();
}

/** Counts a request as slow while it is still waiting after SLOW_AFTER_MS; returns the same promise. */
export function watchRequest(promise) {
  let timer = setTimeout(() => {
    timer = null;
    slow += 1;
    tell();
  }, SLOW_AFTER_MS);
  const done = () => {
    if (timer) {
      clearTimeout(timer);
      return;
    }
    slow -= 1;
    tell();
  };
  promise.then(done, done);
  return promise;
}

const isWaiting = () => slow > 0;

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a request to the API has been waiting for a while. */
export const useSlowServer = () => useSyncExternalStore(subscribe, isWaiting);
