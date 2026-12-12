import { useId, useState } from 'react';
import { Notice, Pagination } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { useConfirm } from '../lib/confirm.js';
import { FEEDBACK_TARGETS, formatDateTime } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { safeReturnPath } from '../lib/links.js';
import { FEEDBACK_STATUSES, statusInfo } from './labels.js';
import { useFilters, useStaff, useStaffAction } from './session.js';
import { FormError, StaffHeader, StatusTag, Tabs } from './ui.jsx';

const VIEWS = {
  new: { status: 'pending', empty: msg('No new reports') },
  checked: { status: 'reviewed', empty: msg('No reports are being checked') },
  corrected: { status: 'resolved', empty: msg('No reports were corrected yet') },
  closed: { status: 'rejected', empty: msg('No reports were closed without a change') },
};

function Report({ report, busy, error, onSave }) {
  const id = useId();
  const [status, setStatus] = useState(report.status);
  const [notes, setNotes] = useState(report.admin_notes ?? '');
  const changed = status !== report.status || notes.trim() !== (report.admin_notes ?? '');
  // Reports come from visitors, so only addresses on this site become links.
  const page = safeReturnPath(report.page_url);

  function submit(event) {
    event.preventDefault();
    onSave({ status, admin_notes: notes.trim() });
  }

  return (
    <li className="grid gap-x-10 gap-y-4 py-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="text-lg">{report.target_label || t(FEEDBACK_TARGETS[report.target_type])}</h2>
          <StatusTag status={report.status} kind="feedback" />
        </div>
        <p className="mt-1 text-sm text-muted">
          <time dateTime={report.created_at}>{formatDateTime(report.created_at)}</time>
          {report.email && (
            <>
              , {t('from')}{' '}
              <a href={`mailto:${report.email}`} className="link break-all">
                {report.email}
              </a>
            </>
          )}
        </p>
        <p className="mt-3 break-words whitespace-pre-line">{report.message}</p>
        {page && (
          <p className="mt-3 text-sm">
            <a href={page} target="_blank" rel="noopener" className="link">
              {t('Open the page it is about')} <span className="sr-only">{t('(opens in a new tab)')}</span>
            </a>
          </p>
        )}
      </div>
      <form onSubmit={submit} className="space-y-3">
        <div>
          <label htmlFor={`${id}-status`} className="field-label">
            {t('Status')}
          </label>
          <select id={`${id}-status`} className="field" value={status} onChange={(event) => setStatus(event.target.value)}>
            {FEEDBACK_STATUSES.map((value) => (
              <option key={value} value={value}>
                {statusInfo(value, 'feedback').label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-notes`} className="field-label">
            {t('Staff notes')}
          </label>
          <textarea
            id={`${id}-notes`}
            className="field"
            rows={2}
            maxLength={2000}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            style={{ minHeight: '4.5rem' }}
          />
          {report.reviewed_by_name && <p className="field-hint">{t('Last handled by {name}.', { name: report.reviewed_by_name })}</p>}
        </div>
        <FormError error={error} />
        <button type="submit" className="btn btn-sm" disabled={!changed || busy}>
          {busy ? t('Saving…') : t('Save')}
        </button>
      </form>
    </li>
  );
}

export default function Reports() {
  useTitle(t('Visitor reports'));
  const [filter, setFilter] = useFilters();
  const view = Object.hasOwn(VIEWS, filter('show')) ? filter('show') : 'new';
  const counts = useStaff('/dashboard').data?.counts;
  const result = useStaff('/feedback', { status: VIEWS[view].status, page: filter('page') }, { keepPrevious: true });
  // Held here because a report that is saved with another status leaves this list.
  const action = useStaffAction();
  const [message, setMessage] = useState(null);
  const confirm = useConfirm();

  async function save(report, body) {
    setMessage(null);
    const moved = body.status !== report.status;
    const status = statusInfo(body.status, 'feedback').label;
    if (moved) {
      const sure = await confirm({
        title: t('Change this report to “{status}”?', { status }),
        message: t('It moves to that list.'),
        confirmLabel: t('Change it'),
      });
      if (!sure) return;
    }
    action.mutate(
      { path: `/feedback/${report.id}`, method: 'PATCH', body },
      { onSuccess: () => setMessage(moved ? t('Saved. The report is now under “{status}”.', { status }) : t('Saved.')) },
    );
  }

  return (
    <>
      <StaffHeader
        title={t('Visitor reports')}
        intro={t('Mistakes that visitors reported. Check them against the official records, correct the information, then set the status.')}
      />
      <Tabs
        label={t('Reports by status')}
        items={Object.entries(VIEWS).map(([key, item]) => ({
          label: statusInfo(item.status, 'feedback').label,
          to: `?show=${key}`,
          current: key === view,
          count: key === 'new' ? counts?.pending_feedback : undefined,
        }))}
      />
      {message && (
        <Notice tone="ok" className="mb-2">
          <p role="status">{message}</p>
        </Notice>
      )}
      <Async result={result} label={t('Loading reports')}>
        {(reports, meta) =>
          reports.length === 0 ? (
            <EmptyState title={t(VIEWS[view].empty)} />
          ) : (
            <>
              <ul className="divide-y divide-rule border-b border-rule">
                {reports.map((report) => {
                  const current = action.variables?.path === `/feedback/${report.id}`;
                  return (
                    <Report
                      key={report.id}
                      report={report}
                      busy={current && action.isPending}
                      error={current ? action.error : null}
                      onSave={(body) => save(report, body)}
                    />
                  );
                })}
              </ul>
              <Pagination meta={meta} onPage={(page) => setFilter({ page: page > 1 ? String(page) : '' })} />
            </>
          )
        }
      </Async>
    </>
  );
}
