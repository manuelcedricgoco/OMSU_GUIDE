import { useState } from 'react';
import { Notice, Section } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm } from '../lib/confirm.js';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { SETTINGS_FIELDS } from './fields.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { useMe, useStaff, useStaffAction } from './session.js';
import { FormError, FormFields, Saved, StaffHeader } from './ui.jsx';

function SettingsForm({ settings }) {
  const action = useStaffAction();
  const form = useRecordForm(SETTINGS_FIELDS, settings);
  const [errors, setErrors] = useState({});
  const [saved, setSaved] = useState(false);
  const confirm = useConfirm();
  useUnsavedWarning(form.dirty);

  async function submit(event) {
    event.preventDefault();
    setSaved(false);
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(SETTINGS_FIELDS, missing, 'settings');
      return;
    }
    const sure = await confirm({
      title: t('Save the site settings?'),
      message: t('Visitors see the change on every page right away.'),
      confirmLabel: t('Save settings'),
    });
    if (!sure) return;
    const sent = form.values;
    action.mutate(
      { path: '/settings', method: 'PATCH', body: form.changes() },
      {
        onSuccess: () => {
          form.markSaved(sent);
          setSaved(true);
        },
        onError: (error) => focusFirstError(SETTINGS_FIELDS, fieldErrors(error), 'settings'),
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="max-w-3xl">
      <FormFields
        fields={SETTINGS_FIELDS}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        disabled={action.isPending}
        idPrefix="settings"
      />
      <FormError error={action.error} fields={SETTINGS_FIELDS} />
      <div className="form-actions">
        <button type="submit" className="btn btn-royal" disabled={!form.dirty || action.isPending}>
          {action.isPending ? t('Saving…') : t('Save settings')}
        </button>
        <Saved>{saved && !form.dirty ? t('Saved.') : null}</Saved>
      </div>
    </form>
  );
}

/** Whether visitors can have their questions answered by AI. */
function AiAnswers({ settings }) {
  const action = useStaffAction();
  const confirm = useConfirm();
  const hasKey = useMe().data?.features?.ai;
  const on = settings.assistant_enabled;

  async function change() {
    const sure = await confirm(
      on
        ? {
            title: t('Turn off AI answers?'),
            message: t('Visitors who ask a question will see matching information from OMSU-GUIDE instead.'),
            confirmLabel: t('Turn off'),
          }
        : {
            title: t('Turn on AI answers?'),
            message: (
              <>
                <p>
                  {t('Google’s rules allow only people who are 18 or older to use Gemini, and not in an app that younger people are likely to use. Many visitors here are senior high school students, so ask the university first whether this is allowed.')}
                </p>
                <p>{t('Visitors must say that they are 18 or older before AI answers them. With a free key, people at Google may read their questions.')}</p>
              </>
            ),
            confirmLabel: t('Turn on'),
          },
    );
    if (sure) action.mutate({ path: '/settings', method: 'PATCH', body: { assistant_enabled: !on } });
  }

  return (
    <Section title={t('AI answers')} className="mt-12 max-w-3xl border-t border-rule pt-8">
      <p>
        {t('Visitors can ask questions on every page. With AI answers, Google’s Gemini writes the answer from what is published here. Without them, visitors see the matching information itself.')}
      </p>
      {hasKey === false && (
        <Notice tone="caution" className="mt-4">
          {t('The server has no key for Gemini yet, so nobody gets AI answers. The setup guide explains how to add one.')}
        </Notice>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-4">
        <p className="font-bold text-navy-900">{on ? t('AI answers are on.') : t('AI answers are off.')}</p>
        <button type="button" className="btn btn-quiet" disabled={action.isPending} onClick={change}>
          {on ? t('Turn off') : t('Turn on')}
        </button>
      </div>
      <FormError error={action.error} fields={[]} />
    </Section>
  );
}

export default function SiteSettings() {
  useTitle(t('Site settings'));
  const result = useStaff('/settings');
  return (
    <>
      <StaffHeader title={t('Site settings')} intro={t('Names, contact details and the disclaimer shown across the public site.')} />
      <Async result={result} label={t('Loading settings')}>
        {(settings) => (
          <>
            <SettingsForm settings={settings} />
            <AiAnswers settings={settings} />
          </>
        )}
      </Async>
    </>
  );
}
