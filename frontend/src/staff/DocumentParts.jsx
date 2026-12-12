import { FileText, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useConfirm } from '../lib/confirm.js';
import { t } from '../lib/i18n.js';
import { byAndOn } from './labels.js';
import { READING_STATUSES } from './reading.js';
import { staffRequest } from './request.js';
import { useStaff, useStaffAction } from './session.js';

// Files whose subjects AI can list.
const READABLE_KINDS = ['curriculum', 'prospectus', 'program_guide'];

/** Opens a stored file through a link that only works for a few minutes. */
export function OpenFile({ document, children }) {
  const [state, setState] = useState({ busy: false, error: null });

  async function open() {
    setState({ busy: true, error: null });
    // Open the tab during the click so browsers do not block it, then point it at the file.
    const tab = window.open('about:blank', '_blank');
    try {
      const { data } = await staffRequest(`/documents/${document.id}/url`);
      if (tab) {
        tab.opener = null;
        tab.location.href = data.url;
      } else {
        window.location.href = data.url;
      }
      setState({ busy: false, error: null });
    } catch (error) {
      tab?.close();
      setState({ busy: false, error: error.message });
    }
  }

  return (
    <>
      <button type="button" className="link inline-flex cursor-pointer items-center gap-1.5 text-left font-bold" disabled={state.busy} onClick={open}>
        <FileText size={16} aria-hidden="true" className="shrink-0" /> {children ?? document.title}{' '}
        <span className="sr-only">{t('(opens in a new tab)')}</span>
      </button>
      {state.error && (
        <p role="alert" className="field-error">
          {state.error}
        </p>
      )}
    </>
  );
}

/** The file itself on the page, loaded when someone opens it, to compare against. */
export function FilePreview({ document }) {
  const [state, setState] = useState({ url: null, error: null, busy: false });

  async function load(event) {
    if (!event.currentTarget.open || state.url || state.busy) return;
    setState({ url: null, error: null, busy: true });
    try {
      const { data } = await staffRequest(`/documents/${document.id}/url`);
      setState({ url: data.url, error: null, busy: false });
    } catch (error) {
      setState({ url: null, error: error.message, busy: false });
    }
  }

  return (
    <details className="mb-6 rounded-lg border border-rule bg-white" onToggle={load}>
      <summary className="cursor-pointer px-4 py-3 font-bold">{t('Show the file on this page')}</summary>
      <div className="border-t border-rule p-3">
        {state.error && (
          <p role="alert" className="field-error">
            {state.error}
          </p>
        )}
        {state.busy && <p className="text-muted">{t('Loading the file…')}</p>}
        {state.url &&
          (document.mime_type === 'application/pdf' ? (
            <iframe src={state.url} title={document.title} className="h-[75vh] w-full rounded border border-rule" />
          ) : (
            <img src={state.url} alt={document.title} className="mx-auto max-h-[75vh] w-auto" />
          ))}
      </div>
    </details>
  );
}

/** Sends a file to Gemini, after saying what that means, and opens the reading. */
export function StartReading({ document, label, className = 'btn btn-royal' }) {
  const action = useStaffAction();
  const confirm = useConfirm();
  const navigate = useNavigate();

  async function start() {
    const sure = await confirm({
      title: t('Send this file to Google’s Gemini?'),
      message: (
        <>
          <p>{t('Gemini reads {title} and lists its subjects for you to check. This takes a minute or two.', { title: document.title })}</p>
          <p>
            {t(
              'On the free plan, Google may keep what is sent and people at Google may read it. Send only official curriculum files, never files with personal information such as student names or grades.',
            )}
          </p>
        </>
      ),
      confirmLabel: t('Send it'),
      tone: 'plain',
    });
    if (!sure) return;
    action.mutate(
      { path: '/readings', body: { document_id: document.id } },
      { onSuccess: ({ data }) => navigate(`/staff/documents/reading/${data.id}`) },
    );
  }

  return (
    <>
      <button type="button" className={className} disabled={action.isPending} onClick={start}>
        <Sparkles size={18} aria-hidden="true" /> {action.isPending ? t('Sending…') : label}
      </button>
      {action.error && (
        <p role="alert" className="field-error">
          {action.error.message}
        </p>
      )}
    </>
  );
}

/** In a document's panel: its AI readings, and the way to start one. */
export function AiReadings({ document, me }) {
  const allowed = me.permissions.edit_academic_content && READABLE_KINDS.includes(document.document_type);
  const result = useStaff('/readings', { document_id: document.id }, { enabled: allowed && Boolean(me.features?.ai) });
  if (!allowed) return null;
  const readings = result.data ?? [];
  const running = readings.some((reading) => reading.status === 'reading');

  return (
    <section className="border-t border-rule pt-6" aria-labelledby={`readings-${document.id}`}>
      <h3 id={`readings-${document.id}`} className="text-lg">
        {t('Subjects read by AI')}
      </h3>
      {!me.features?.ai ? (
        <p className="mt-2 max-w-prose text-muted">{t('AI reading is not set up on this server yet. It needs a Gemini key in the API settings.')}</p>
      ) : !document.program_id ? (
        <p className="mt-2 max-w-prose text-muted">{t('File this document under a program, and AI can list its subjects for you to check.')}</p>
      ) : (
        <>
          <p className="mt-2 max-w-prose text-muted">
            {t('AI lists the subjects of this file. You compare every one with the file before a draft curriculum is made from them.')}
          </p>
          {readings.length > 0 && (
            <ul className="mt-3 space-y-1">
              {readings.map((reading) => (
                <li key={reading.id}>
                  <Link to={`/staff/documents/reading/${reading.id}`} className="link font-bold">
                    {t(READING_STATUSES[reading.status])}
                  </Link>{' '}
                  <span className="text-sm text-muted">{byAndOn(t('Started'), reading.created_by_name, reading.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          {!running && (
            <div className="mt-4">
              <StartReading
                document={document}
                label={readings.length > 0 ? t('Read it again with AI') : t('List its subjects with AI')}
                className="btn btn-quiet"
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
