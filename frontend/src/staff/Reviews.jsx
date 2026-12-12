import { Link } from 'react-router';
import { Pagination, SampleTag } from '../components/Bits.jsx';
import { Async, EmptyState } from '../components/States.jsx';
import { formatDateTime } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { ENTITY_LABELS, submissionKind } from './labels.js';
import { FilterSelect } from './RecordList.jsx';
import { useFilters, useMe, useStaff } from './session.js';
import { DataTable, RecordLabel, StaffHeader, StatusTag, Tabs } from './ui.jsx';

const VIEWS = {
  open: { statuses: 'submitted,under_review,approved', empty: msg('Nothing is in review') },
  drafts: { label: msg('Not submitted'), statuses: 'draft', empty: msg('No changes are waiting to be submitted') },
  returned: { label: msg('Returned'), statuses: 'rejected', empty: msg('Nothing was returned for correction') },
  published: { label: msg('Published'), statuses: 'published', empty: msg('Nothing has been published through a review yet') },
};

function Row({ review }) {
  return (
    <tr>
      <td>
        <div className="tagged">
          <Link to={`/staff/reviews/${review.id}`} className="link font-bold">
            <RecordLabel label={review.entity_label} />
          </Link>
          <SampleTag show={review.is_sample} />
        </div>
        <p className="text-sm text-muted">{submissionKind(review)}</p>
      </td>
      <td data-label={t('Submitted by')}>
        {review.submitted_by_name ?? review.created_by_name ?? '—'}
        {review.department && <p className="text-sm text-muted">{review.department.name}</p>}
      </td>
      <td className="whitespace-nowrap" data-label={t('Last change')}>
        <time dateTime={review.updated_at}>{formatDateTime(review.updated_at)}</time>
      </td>
      <td>
        <StatusTag status={review.status} kind="review" />
      </td>
    </tr>
  );
}

export default function Reviews() {
  useTitle(t('Submissions'));
  const [filter, setFilter] = useFilters();
  const me = useMe().data;
  const isReviewer = me.permissions.review_submissions;
  const view = Object.hasOwn(VIEWS, filter('show')) ? filter('show') : 'open';
  const kind = filter('kind');
  const counts = useStaff('/dashboard').data?.counts;
  const result = useStaff(
    '/reviews',
    { status: VIEWS[view].statuses, entity_type: kind, page: filter('page') },
    { keepPrevious: true },
  );

  return (
    <>
      <StaffHeader
        title={t('Submissions')}
        intro={
          isReviewer
            ? t('Check what departments submit against the official records. Nothing appears on the public site until it is approved and published here.')
            : t('What your department submitted for review. Content administrators approve and publish it.')
        }
      />
      <Tabs
        label={t('Submissions by status')}
        items={Object.entries(VIEWS).map(([key, item]) => ({
          label: t(item.label ?? (isReviewer ? msg('To review or publish') : msg('In review'))),
          to: `?show=${key}${kind ? `&kind=${kind}` : ''}`,
          current: key === view,
          count: key === 'open' ? counts?.pending_submissions : undefined,
        }))}
      />
      <div className="mb-5 max-w-xs">
        <FilterSelect
          label={t('Kind of record')}
          all={t('Every kind')}
          value={kind}
          onChange={(value) => setFilter({ kind: value })}
          choices={Object.entries(ENTITY_LABELS).map(([value, label]) => ({ value, label }))}
        />
      </div>
      <Async result={result} label={t('Loading submissions')}>
        {(rows, meta) =>
          rows.length === 0 ? (
            <EmptyState title={t(VIEWS[view].empty)}>
              {view === 'open' && !isReviewer && (
                <p>{t('Open a program, subject, career or curriculum and submit it. It stays here until it is published or returned.')}</p>
              )}
            </EmptyState>
          ) : (
            <>
              <DataTable caption={t('Submissions')} head={[msg('Record'), msg('Submitted by'), msg('Last change'), msg('Status')]}>
                {rows.map((review) => (
                  <Row key={review.id} review={review} />
                ))}
              </DataTable>
              <Pagination meta={meta} onPage={(page) => setFilter({ page: page > 1 ? String(page) : '' })} />
            </>
          )
        }
      </Async>
    </>
  );
}
