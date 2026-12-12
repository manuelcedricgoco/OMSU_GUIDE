import { AppError, fromAuthError } from '../lib/errors.js';
import { unwrap } from '../lib/http.js';
import { passwordEmail } from './passwordEmail.js';

const HOUR_MS = 3_600_000;
const EMAILS_PER_HOUR = 3;

const isStaff = (account) => Boolean(account?.is_active && account.role);

/** "Forgot password": a one-time link by email, then a new password. */
export function createPasswordReset({ services, mailer, config }) {
  const recentEmails = new Map(); // account id → when its latest links were sent

  /** Keeps strangers from filling someone's inbox, or using up the day's free emails. */
  function mayEmail(accountId) {
    const now = Date.now();
    const recent = (recentEmails.get(accountId) ?? []).filter((time) => now - time < HOUR_MS);
    if (recent.length >= EMAILS_PER_HOUR) return false;
    recentEmails.set(accountId, [...recent, now]);
    return true;
  }

  /** Emails a link if the address belongs to an active staff account. */
  async function sendLink({ email, language }) {
    const db = services.serviceAs(null);
    const account = unwrap(await db.from('profiles').select('id, full_name, role, is_active').eq('email', email).maybeSingle());
    if (!isStaff(account) || !mayEmail(account.id)) return;

    const { data, error } = await db.auth.admin.generateLink({ type: 'recovery', email });
    if (error) throw error;
    // After the #, so browsers never send the token to a web server or put it in a log.
    const link = `${config.webUrl}/staff/reset-password#token=${encodeURIComponent(data.properties.hashed_token)}`;
    await mailer.send({ to: email, ...passwordEmail({ name: account.full_name, link, language }) });
  }

  /** Sets the password of whoever the link was sent to, and ends their sessions everywhere. */
  async function choosePassword({ token, password }) {
    const userId = await services.verifyRecoveryToken(token);
    if (!userId) {
      throw new AppError(410, 'LINK_EXPIRED', 'This link has expired or was already used. Ask for a new one.');
    }
    const db = services.serviceAs(userId);
    const account = unwrap(await db.from('profiles').select('id, role, is_active').eq('id', userId).maybeSingle());
    if (!isStaff(account)) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account does not have staff access. Ask the system administrator to activate it.');
    }
    const { error } = await db.auth.admin.updateUserById(userId, { password });
    if (error) throw fromAuthError(error, 'Your password could not be changed. Please try again.');
    unwrap(
      await db.from('profiles').update({ must_change_password: false, password_changed_at: new Date().toISOString() }).eq('id', userId),
    );
  }

  return {
    ready: () => mailer.ready && services.hasServiceKey() && Boolean(config.webUrl),
    sendLink,
    choosePassword,
  };
}
