import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { apiRequest, fieldErrors } from '../lib/api.js';
import { useConfirm, useLeaveWarning } from '../lib/confirm.js';
import { FEEDBACK_TARGETS } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { safeReturnPath } from '../lib/links.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_MESSAGE = 10;
const MAX_MESSAGE = 2000;
const VISIBLE_FIELDS = new Set(['message', 'email']);

const leaveQuestion = () => ({
  title: t('Leave without sending?'),
  message: t('Your report has not been sent yet.'),
  confirmLabel: t('Leave'),
  cancelLabel: t('Stay here'),
});

export default function Feedback() {
  useTitle(t('Report a mistake'));
  const [params] = useSearchParams();
  const requestedType = params.get('type');
  const initialType = requestedType && FEEDBACK_TARGETS[requestedType] ? requestedType : 'page';
  const targetId = UUID.test(params.get('id') ?? '') ? params.get('id') : null;
  const targetLabel = (params.get('label') ?? '').trim().slice(0, 200);
  const from = safeReturnPath(params.get('from'));

  const [type, setType] = useState(initialType);
  const [message, setMessage] = useState('');
  const [clientErrors, setClientErrors] = useState({});
  const send = useMutation({ mutationFn: (body) => apiRequest('/feedback', { method: 'POST', body }) });
  const doneRef = useRef(null);
  const confirm = useConfirm();
  useLeaveWarning(message.trim() !== '' && !send.isSuccess, leaveQuestion);

  useEffect(() => {
    if (send.isSuccess) doneRef.current?.focus();
  }, [send.isSuccess]);

  const serverErrors = send.isError ? fieldErrors(send.error) : {};
  const errors = { ...serverErrors, ...clientErrors };
  // Problems with fields the visitor cannot see (such as the page address) are shown as one message.
  const hiddenErrors = Object.entries(serverErrors)
    .filter(([field]) => !VISIBLE_FIELDS.has(field))
    .map(([, text]) => text);
  const generalError = send.isError
    ? hiddenErrors.join(' ') || (Object.keys(serverErrors).length === 0 ? send.error.message : null)
    : null;

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const found = {};
    if (message.trim().length < MIN_MESSAGE) {
      found.message = t('Write at least {count} characters so staff can find what needs fixing.', { count: MIN_MESSAGE });
    }
    if (email && !EMAIL.test(email)) found.email = t('Enter an email address like name@example.com, or leave it blank.');
    setClientErrors(found);
    if (Object.keys(found).length > 0) {
      document.getElementById(found.message ? 'feedback-message' : 'feedback-email')?.focus();
      return;
    }
    const sure = await confirm({
      title: t('Send this report?'),
      message: email
        ? t('Staff will read it and can reply to {email}.', { email })
        : t('Staff will read it. Without an email address, they cannot reply to you.'),
      confirmLabel: t('Send report'),
    });
    if (!sure) return;
    send.mutate({
      target_type: type,
      // The record id only describes what the visitor came from.
      target_id: type === initialType ? targetId : null,
      target_label: targetLabel || undefined,
      page_url: from || undefined,
      message: message.trim(),
      email: email || undefined,
      website: String(form.get('website') ?? '') || undefined,
    });
  }

  if (send.isSuccess) {
    return (
      <div className="page">
        <section className="max-w-2xl py-12">
          <h1 ref={doneRef} tabIndex={-1} className="page-title outline-none">
            {t('Report sent')}
          </h1>
          <p className="mt-4 text-lg">
            {t('Thank you. Staff who maintain OMSU-GUIDE will check it against the official records and correct the information if needed.')}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {from && (
              <Link to={from} className="btn">
                {t('Go back to the page')}
              </Link>
            )}
            <Link to="/" className="btn btn-quiet">
              {t('Go to the home page')}
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page">
      <section className="max-w-2xl pt-8">
        <h1 className="page-title">{t('Report a mistake')}</h1>
        <p className="mt-3 text-lg text-muted">
          {t('Tell us what looks wrong or out of date. Staff check every report against the university’s official records.')}
        </p>

        <form noValidate onSubmit={submit} className="mt-8 space-y-6">
          {targetLabel && (
            <div className="rounded-lg border border-rule bg-white px-4 py-3">
              <p className="label">{t('You are reporting about')}</p>
              <p className="font-bold text-navy-900">{targetLabel}</p>
            </div>
          )}

          <div>
            <label htmlFor="feedback-type" className="field-label">
              {t('What is it about?')}
            </label>
            <select id="feedback-type" className="field" value={type} onChange={(event) => setType(event.target.value)}>
              {Object.entries(FEEDBACK_TARGETS).map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="feedback-message" className="field-label">
              {t('What should be corrected?')}
            </label>
            <textarea
              id="feedback-message"
              name="message"
              className="field"
              rows={6}
              maxLength={MAX_MESSAGE}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              aria-invalid={errors.message ? 'true' : undefined}
              aria-describedby="feedback-message-hint feedback-message-error"
            />
            <p id="feedback-message-hint" className="field-hint">
              {t('For example: the subject code, the correct units, or where you saw the right information. {count} of {max} characters.', {
                count: message.length,
                max: MAX_MESSAGE,
              })}
            </p>
            {errors.message && (
              <p id="feedback-message-error" className="field-error">
                {errors.message}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="feedback-email" className="field-label">
              {t('Your email')} <span className="font-normal text-muted">{t('(optional)')}</span>
            </label>
            <input
              id="feedback-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              className="field"
              aria-invalid={errors.email ? 'true' : undefined}
              aria-describedby="feedback-email-hint feedback-email-error"
            />
            <p id="feedback-email-hint" className="field-hint">
              {t('Only if you would like a reply. Leave it blank to report without it.')}
            </p>
            {errors.email && (
              <p id="feedback-email-error" className="field-error">
                {errors.email}
              </p>
            )}
          </div>

          {/* Hidden from people; automated scripts tend to fill it in. */}
          <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label htmlFor="feedback-website">{t('Leave this field empty')}</label>
            <input id="feedback-website" name="website" type="text" tabIndex={-1} autoComplete="off" />
          </div>

          {generalError && (
            <Notice tone="danger">
              <p role="alert">{generalError}</p>
            </Notice>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="btn btn-royal" disabled={send.isPending}>
              {send.isPending ? t('Sending report…') : t('Send report')}
            </button>
            {from && (
              <Link to={from} className="btn btn-quiet">
                {t('Cancel')}
              </Link>
            )}
          </div>

          <p className="text-sm text-muted">
            {t('We keep what you write, the page it is about and, if you give it, your email address. Only authorized staff read reports.')}{' '}
            <Link to="/about#privacy" className="link">
              {t('Privacy')}
            </Link>
          </p>
        </form>
      </section>
    </div>
  );
}
