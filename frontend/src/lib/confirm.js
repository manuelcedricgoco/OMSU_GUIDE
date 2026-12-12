import { createContext, useContext, useEffect } from 'react';
import { useBlocker } from 'react-router';
import { t } from './i18n.js';

export const ConfirmContext = createContext(() => Promise.resolve(false));

/**
 * Asks before doing something:
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title, message, confirmLabel, tone })) …
 *
 * `tone` is "danger" for what is hard to undo. Canceling gives false.
 */
export const useConfirm = () => useContext(ConfirmContext);

/** For a form's Cancel button: closes it, after asking when something was typed. */
export function useDiscard(dirty, close) {
  const confirm = useConfirm();
  return async () => {
    const sure =
      !dirty ||
      (await confirm({
        title: t('Discard what you typed?'),
        message: t('It has not been saved.'),
        confirmLabel: t('Discard'),
        cancelLabel: t('Keep editing'),
        tone: 'danger',
      }));
    if (sure) close();
  };
}

/**
 * Asks before going to another page while `active`. `question` is a function
 * outside the component that gives the words to ask with. Moving on after
 * saving carries { saved: true }, so it never asks.
 */
export function useLeaveWarning(active, question) {
  const confirm = useConfirm();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      active && !nextLocation.state?.saved && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return undefined;
    let asking = true;
    confirm({ ...question(), tone: 'danger' }).then((leave) => {
      // Pressing Back again asks again; only the last answer counts.
      if (!asking) return;
      if (leave) blocker.proceed();
      else blocker.reset();
    });
    return () => {
      asking = false;
    };
  }, [blocker, confirm, question]);
}
