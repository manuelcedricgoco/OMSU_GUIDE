import { useState } from 'react';
import { Notice } from '../components/Bits.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm } from '../lib/confirm.js';
import { t } from '../lib/i18n.js';
import { staffRequest } from './request.js';
import { useMe, useStaffTask } from './session.js';
import { supabase } from './supabase.js';
import { Saved } from './ui.jsx';

/** The API's rules, checked here first so people see them without a round trip. */
function passwordProblem(password) {
  if (password.length < 10) return t('Use at least 10 characters.');
  if (password.length > 72) return t('Use at most 72 characters.');
  if (!/[A-Za-z]/.test(password)) return t('Include at least one letter.');
  if (!/[0-9]/.test(password)) return t('Include at least one number.');
  return null;
}

/**
 * A new password, typed twice. `save(password)` stores it; `ask` is a question
 * to confirm first.
 */
export function PasswordForm({ save, submitLabel, ask, onSaved, renderError = (error) => <p role="alert">{error.message}</p> }) {
  const [errors, setErrors] = useState({});
  const [done, setDone] = useState(false);
  const change = useStaffTask(save);
  const confirm = useConfirm();

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const password = String(data.get('password') ?? '');
    const repeat = String(data.get('repeat') ?? '');
    const found = {};
    const problem = passwordProblem(password);
    if (problem) found.password = problem;
    else if (password !== repeat) found.repeat = t('The two passwords are different.');
    setErrors(found);
    setDone(false);
    if (Object.keys(found).length > 0) {
      form.querySelector(`[name=${found.password ? 'password' : 'repeat'}]`)?.focus();
      return;
    }
    if (ask && !(await confirm(ask))) return;
    change.mutate(password, {
      onSuccess: () => {
        form.reset();
        setDone(true);
        onSaved?.();
      },
    });
  }

  const serverErrors = change.isError ? fieldErrors(change.error) : {};
  const shown = { ...serverErrors, ...errors };
  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div>
        <label htmlFor="new-password" className="field-label">
          {t('New password')}
        </label>
        <input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          className="field"
          aria-invalid={shown.password ? 'true' : undefined}
          aria-describedby="new-password-hint new-password-error"
        />
        <p id="new-password-hint" className="field-hint">
          {t('At least 10 characters, with letters and numbers.')}
        </p>
        {shown.password && (
          <p id="new-password-error" className="field-error">
            {shown.password}
          </p>
        )}
      </div>
      <div>
        <label htmlFor="repeat-password" className="field-label">
          {t('New password again')}
        </label>
        <input
          id="repeat-password"
          name="repeat"
          type="password"
          autoComplete="new-password"
          className="field"
          aria-invalid={shown.repeat ? 'true' : undefined}
          aria-describedby={shown.repeat ? 'repeat-password-error' : undefined}
        />
        {shown.repeat && (
          <p id="repeat-password-error" className="field-error">
            {shown.repeat}
          </p>
        )}
      </div>
      {change.isError && !serverErrors.password && <Notice tone="danger">{renderError(change.error)}</Notice>}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" className="btn btn-royal" disabled={change.isPending}>
          {change.isPending ? t('Saving…') : submitLabel}
        </button>
        <Saved>{done && !change.isPending ? t('Password changed.') : null}</Saved>
      </div>
    </form>
  );
}

/** For the person who is signed in. */
export function ChangePassword({ submitLabel, ask }) {
  const me = useMe().data;

  // Supabase ends every session of an account when its password changes, this
  // one included, so signing in again with the new password keeps people here.
  async function save(password) {
    await staffRequest('/me/password', { method: 'POST', body: { password } });
    const { error } = await supabase().auth.signInWithPassword({ email: me?.email, password });
    if (error) await supabase().auth.signOut({ scope: 'local' });
  }

  return <PasswordForm save={save} submitLabel={submitLabel} ask={ask} />;
}
