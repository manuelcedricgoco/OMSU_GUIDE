import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { apiRequest, fieldErrors } from '../lib/api.js';
import { useTitle } from '../lib/hooks.js';
import { getLanguage, t } from '../lib/i18n.js';
import { PasswordForm } from './PasswordForm.jsx';
import { SignInFrame } from './SignInFrame.jsx';
import { isSupabaseConfigured, supabase } from './supabase.js';

/** Asks for an email with a link to choose a new password. */
export default function ForgotPassword() {
  useTitle(t('Forgot your password?'));
  const [email, setEmail] = useState('');
  const [missing, setMissing] = useState(false);
  const request = useMutation({
    mutationFn: () => apiRequest('/password/forgot', { method: 'POST', body: { email: email.trim(), language: getLanguage() } }),
  });
  const doneRef = useRef(null);

  useEffect(() => {
    if (request.isSuccess) doneRef.current?.focus();
  }, [request.isSuccess]);

  function submit(event) {
    event.preventDefault();
    const empty = !email.trim();
    setMissing(empty);
    if (empty) document.getElementById('forgot-email')?.focus();
    else request.mutate();
  }

  if (request.isSuccess) {
    return (
      <SignInFrame title={t('Check your email')}>
        <div ref={doneRef} tabIndex={-1} className="mt-4 space-y-4 outline-none">
          <p>
            {t('If {email} belongs to a staff account, a link to choose a new password is on its way. It works once, within one hour.', {
              email: email.trim(),
            })}
          </p>
          <p className="text-muted">
            {t('Nothing after a few minutes? Look in your spam folder, or ask the system administrator to set a temporary password for you.')}
          </p>
          <p>
            <Link to="/staff/sign-in" className="link">
              {t('Back to sign-in')}
            </Link>
          </p>
        </div>
      </SignInFrame>
    );
  }

  const problem = missing ? t('Enter your email address.') : fieldErrors(request.error).email;
  return (
    <SignInFrame title={t('Forgot your password?')}>
      <p className="mt-3 text-muted">{t('Enter the email address of your staff account. A link to choose a new password is sent there.')}</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <div>
          <label htmlFor="forgot-email" className="field-label">
            {t('Email')}
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="username"
            className="field"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={problem ? 'true' : undefined}
            aria-describedby={problem ? 'forgot-email-error' : undefined}
          />
          {problem && (
            <p id="forgot-email-error" className="field-error">
              {problem}
            </p>
          )}
        </div>
        {request.isError && !problem && (
          <Notice tone="danger">
            <p role="alert">{request.error.message}</p>
          </Notice>
        )}
        <button type="submit" className="btn btn-royal w-full" disabled={request.isPending}>
          {request.isPending ? t('Sending…') : t('Send the link')}
        </button>
      </form>
      <p className="mt-6 text-sm">
        <Link to="/staff/sign-in" className="link">
          {t('Back to sign-in')}
        </Link>
      </p>
    </SignInFrame>
  );
}

async function choosePassword({ token, password }) {
  await apiRequest('/password/reset', { method: 'POST', body: { token, password } });
  // The new password ended every session of this account. One still kept by this browser would only fail.
  if (isSupabaseConfigured) await supabase().auth.signOut({ scope: 'local' });
}

/** Where the link in the email leads. */
export function ResetPassword() {
  useTitle(t('Choose a new password'));
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [token] = useState(() => new URLSearchParams(hash.slice(1)).get('token'));
  const [done, setDone] = useState(false);
  const doneRef = useRef(null);

  // The link still works until it is used, so it should not stay in the history of a shared computer.
  useEffect(() => {
    if (hash) navigate({ hash: '' }, { replace: true });
  }, [hash, navigate]);

  useEffect(() => {
    if (done) doneRef.current?.focus();
  }, [done]);

  if (done) {
    return (
      <SignInFrame title={t('Password changed')}>
        <div ref={doneRef} tabIndex={-1} className="mt-4 space-y-6 outline-none">
          <p>{t('You can sign in with your new password now.')}</p>
          <Link to="/staff/sign-in" className="btn btn-royal">
            {t('Sign in')}
          </Link>
        </div>
      </SignInFrame>
    );
  }
  if (!token) {
    return (
      <SignInFrame title={t('This link is not complete')}>
        <p className="mt-4">{t('Open the link in the email again. If it still does not work, ask for a new one.')}</p>
        <Link to="/staff/forgot-password" className="btn btn-royal mt-6">
          {t('Ask for a new link')}
        </Link>
      </SignInFrame>
    );
  }
  return (
    <SignInFrame title={t('Choose a new password')}>
      <p className="mt-3 text-muted">{t('You use it to sign in from now on.')}</p>
      <div className="mt-8">
        <PasswordForm
          submitLabel={t('Save password')}
          save={(password) => choosePassword({ token, password })}
          onSaved={() => setDone(true)}
          renderError={(error) => (
            <>
              <p role="alert">{error.message}</p>
              {(error.code === 'LINK_EXPIRED' || error.code === 'WEAK_PASSWORD') && (
                <p className="mt-2">
                  <Link to="/staff/forgot-password" className="link">
                    {t('Ask for a new link')}
                  </Link>
                </p>
              )}
            </>
          )}
        />
      </div>
    </SignInFrame>
  );
}
