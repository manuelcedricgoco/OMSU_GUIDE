import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { ConfirmContext } from '../lib/confirm.js';
import { t } from '../lib/i18n.js';

/** A question in front of the page. Cancel, Escape and a click outside it all mean no. */
function ConfirmDialog({ title, message, confirmLabel, cancelLabel, tone, onAnswer }) {
  const id = useId();
  const ref = useRef(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // Closing it gives the keyboard back to the button that asked.
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={`${id}-title`}
      aria-describedby={message ? `${id}-message` : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onAnswer(false);
      }}
      onClose={() => {
        // Some browsers close it themselves when Escape is pressed twice.
        if (!ref.current?.open) onAnswer(false);
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onAnswer(false);
      }}
    >
      <div className="modal-body">
        <h2 id={`${id}-title`} className="text-2xl">
          {title}
        </h2>
        {message && (
          <div id={`${id}-message`} className="mt-3 space-y-2">
            {typeof message === 'string' ? <p>{message}</p> : message}
          </div>
        )}
        <div className="modal-actions">
          {/* First, so it has the keyboard when the question opens: pressing Enter twice changes nothing. */}
          <button type="button" className="btn btn-quiet" onClick={() => onAnswer(false)}>
            {cancelLabel ?? t('Cancel')}
          </button>
          <button type="button" className={`btn ${tone === 'danger' ? 'btn-danger' : 'btn-royal'}`} onClick={() => onAnswer(true)}>
            {confirmLabel ?? t('Continue')}
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** Lets everything inside ask questions with useConfirm(). */
export function ConfirmProvider({ children }) {
  const [question, setQuestion] = useState(null);
  const waiting = useRef(null);
  const count = useRef(0);

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        // A newer question takes the place of one nobody answered.
        waiting.current?.(false);
        waiting.current = resolve;
        count.current += 1;
        setQuestion({ ...options, number: count.current });
      }),
    [],
  );

  function answer(yes) {
    const resolve = waiting.current;
    waiting.current = null;
    setQuestion(null);
    resolve?.(yes);
  }

  return (
    <ConfirmContext value={confirm}>
      {children}
      {question && <ConfirmDialog key={question.number} {...question} onAnswer={answer} />}
    </ConfirmContext>
  );
}
