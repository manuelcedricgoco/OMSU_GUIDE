import { useState } from 'react';
import { fieldErrors } from '../lib/api.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { focusFirstError, useRecordForm } from './form.js';
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from './labels.js';
import { ChangePassword } from './PasswordForm.jsx';
import { useMe, useStaffAction } from './session.js';
import { SignOutButton } from './Shell.jsx';
import { FormError, FormFields, Saved, StaffHeader } from './ui.jsx';

const NAME_FIELDS = [{ name: 'full_name', label: msg('Full name'), type: 'text', required: true, maxLength: 120 }];

function NameForm({ me }) {
  const action = useStaffAction();
  const form = useRecordForm(NAME_FIELDS, me);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);

  function submit(event) {
    event.preventDefault();
    setSaved(false);
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(NAME_FIELDS, missing, 'me');
      return;
    }
    const sent = form.values;
    action.mutate(
      { path: '/me', method: 'PATCH', body: form.changes() },
      {
        onSuccess: () => {
          form.markSaved(sent);
          setSaved(true);
        },
      },
    );
  }

  return (
    <form noValidate onSubmit={submit}>
      <FormFields fields={NAME_FIELDS} form={form} errors={{ ...fieldErrors(action.error), ...errors }} disabled={action.isPending} idPrefix="me" />
      <p className="field-hint">{t('Shown to other staff next to what you submit and review.')}</p>
      <FormError error={action.error} fields={NAME_FIELDS} />
      <div className="form-actions">
        <button type="submit" className="btn btn-royal" disabled={!form.dirty || action.isPending}>
          {action.isPending ? t('Saving…') : t('Save name')}
        </button>
        <Saved>{saved && !form.dirty ? t('Saved.') : null}</Saved>
      </div>
    </form>
  );
}

export default function Account() {
  useTitle(t('Your account'));
  const me = useMe().data;
  return (
    <>
      <StaffHeader title={t('Your account')} actions={<SignOutButton />} />
      <div className="max-w-xl space-y-10">
        <section>
          <h2 className="text-2xl">{t('Your role')}</h2>
          <p className="mt-2 font-bold text-navy-900">
            {t(ROLE_LABELS[me.role])}
            {me.department ? `, ${me.department.name}` : ''}
          </p>
          <p className="mt-1 text-muted">{t(ROLE_DESCRIPTIONS[me.role])}</p>
          <p className="mt-1 text-muted">{t('You sign in as {email}.', { email: me.email })}</p>
        </section>
        <section>
          <h2 className="mb-4 text-2xl">{t('Your name')}</h2>
          <NameForm me={me} />
        </section>
        <section>
          <h2 className="mb-4 text-2xl">{t('Change your password')}</h2>
          <ChangePassword
            submitLabel={t('Change password')}
            ask={{
              title: t('Change your password?'),
              message: t('You stay signed in here. Anywhere else you are signed in, you are asked for the new password.'),
              confirmLabel: t('Change password'),
            }}
          />
        </section>
      </div>
    </>
  );
}
