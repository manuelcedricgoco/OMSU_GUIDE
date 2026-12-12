import { useEffect, useState } from 'react';
import { useLeaveWarning } from '../lib/confirm.js';
import { t } from '../lib/i18n.js';
import { missingFields, toFormValues, toPayload } from './fields.js';

/**
 * State of a form made of `fields`, starting from a record (or null for a
 * new one). Give the component a `key` per record, so opening another record
 * starts a new form.
 */
export function useRecordForm(fields, record) {
  const [saved, setSaved] = useState(() => toFormValues(fields, record));
  const [values, setValues] = useState(saved);
  const changed = fields.filter((field) => values[field.name] !== saved[field.name]);
  return {
    values,
    dirty: changed.length > 0,
    set: (name, value) => setValues((current) => ({ ...current, [name]: value })),
    /** Everything in the form, for creating a record. */
    payload: () => toPayload(fields, values),
    /** Only the edited fields, for updating a record. */
    changes: () => toPayload(changed, values),
    missing: () => missingFields(fields, values),
    /** Marks these values (the ones sent to the API) as saved. */
    markSaved: (sent = values) => setSaved(sent),
  };
}

const leaveQuestion = () => ({
  title: t('Leave without saving?'),
  message: t('You have changes that are not saved yet. They will be lost if you leave this page.'),
  confirmLabel: t('Leave'),
  cancelLabel: t('Stay here'),
});

/** Asks before leaving a page with unsaved changes. */
export function useUnsavedWarning(dirty) {
  useLeaveWarning(dirty, leaveQuestion);

  // Closing the tab: browsers only allow their own question here.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

/** Moves the keyboard to the first field with a problem. */
export function focusFirstError(fields, errors, idPrefix) {
  const first = fields.find((field) => errors[field.name]);
  const element = first && document.getElementById(`${idPrefix}-${first.name}`);
  if (!element) return;
  // Fields are off while a form is saving, and cannot take the keyboard until the page has caught up.
  if (element.disabled) requestAnimationFrame(() => element.focus());
  else element.focus();
}
