import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { Loading } from '../components/States.jsx';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { safeReturnPath } from '../lib/links.js';
import { ChangePassword } from './PasswordForm.jsx';
import { signInProblem } from './request.js';
import { useMe, useSession } from './session.js';
import { SignInFrame } from './SignInFrame.jsx';
import { isSupabaseConfigured, supabase } from './supabase.js';

/** Only staff pages can follow sign-in, never the sign-in page itself. */
function pageAfterSignIn(value) {
  const path = safeReturnPath(value);
  return path.startsWith('/staff/') && !path.startsWith('/staff/sign-in') ? path : '/staff';
}

export default function SignIn() {
  useTitle(t('Staff sign-in'));
  const session = useSession();
  const [params] = useSearchParams();
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!isSupabaseConfigured) {
    return (
      <SignInFrame title={t('Staff sign-in')}>
        <Notice tone="caution" className="mt-6">
          <p>{t('Staff sign-in is not set up on this server. Add the Supabase address and publishable key to the web client settings.')}</p>
        </Notice>
      </SignInFrame>
    );
  }
  if (session === undefined) return <Loading label={t('Checking your sign-in')} className="page" />;
  if (session) return <Navigate to={pageAfterSignIn(params.get('next'))} replace />;

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    if (!email || !password) {
      setProblem(t('Enter your email address and password.'));
      return;
    }
    setBusy(true);
    setProblem(null);
    const { error } = await supabase().auth.signInWithPassword({ email, password });
    setBusy(false);
    // A successful sign-in changes the session, which moves to the portal.
    if (error) setProblem(signInProblem(error));
  }

  return (
    <SignInFrame title={t('Staff sign-in')}>
      <p className="mt-3 text-muted">{t('For Occidental Mindoro State University staff who keep OMSU-GUIDE up to date.')}</p>
      <form onSubmit={submit} noValidate className="mt-8 space-y-5">
        <div>
          <label htmlFor="sign-in-email" className="field-label">
            {t('Email')}
          </label>
          <input id="sign-in-email" name="email" type="email" autoComplete="username" className="field" />
        </div>
        <div>
          <label htmlFor="sign-in-password" className="field-label">
            {t('Password')}
          </label>
          <input id="sign-in-password" name="password" type="password" autoComplete="current-password" className="field" />
        </div>
        {problem && (
          <Notice tone="danger">
            <p role="alert">{problem}</p>
          </Notice>
        )}
        <button type="submit" className="btn btn-royal w-full" disabled={busy}>
          {busy ? t('Signing in…') : t('Sign in')}
        </button>
      </form>
      <p className="mt-6 text-sm">
        <Link to="/staff/forgot-password" className="link">
          {t('Forgot your password?')}
        </Link>
      </p>
    </SignInFrame>
  );
}

/** First sign-in with a temporary password: choosing a new one comes before everything else. */
export function SetPassword() {
  useTitle(t('Choose a new password'));
  const session = useSession();
  const me = useMe();
  if (session === undefined || (session && me.isPending)) return <Loading label={t('Checking your sign-in')} className="page" />;
  if (!session) return <Navigate to="/staff/sign-in" replace />;
  if (me.data && !me.data.must_change_password) return <Navigate to="/staff" replace />;
  return (
    <SignInFrame title={t('Choose a new password')}>
      <p className="mt-3 text-muted">
        {t('You signed in with a temporary password. Choose your own before you continue.')}
      </p>
      <div className="mt-8">
        <ChangePassword submitLabel={t('Save password and continue')} />
      </div>
    </SignInFrame>
  );
}
