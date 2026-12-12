import { Link } from 'react-router';
import { Async } from '../components/States.jsx';
import { formatDateTime } from '../lib/format.js';
import { useSite, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { submissionKind } from './labels.js';
import { useMe, useStaff } from './session.js';
import { RecordLabel, StaffHeader, StatusTag } from './ui.jsx';

/** Work waiting for this person, most urgent first. */
function attentionItems(counts, permissions) {
  const items = [];
  const add = (count, to, one, many) => {
    if (count > 0) items.push({ to, count, text: count === 1 ? one : many });
  };
  if (permissions.review_submissions) {
    add(counts.pending_submissions, '/staff/reviews', t('submission to review or publish'), t('submissions to review or publish'));
  } else if (permissions.edit_academic_content) {
    add(counts.rejected_submissions, '/staff/reviews?show=returned', t('submission returned for correction'), t('submissions returned for correction'));
    add(counts.pending_submissions, '/staff/reviews', t('submission from your department in review'), t('submissions from your department in review'));
  }
  if (permissions.edit_academic_content) {
    add(counts.draft_curricula, '/staff/curricula?status=draft', t('curriculum draft to finish'), t('curriculum drafts to finish'));
  }
  if (permissions.verify_documents) {
    add(counts.pending_documents, '/staff/documents?status=pending', t('document to verify'), t('documents to verify'));
  }
  if (permissions.triage_feedback) {
    add(counts.pending_feedback, '/staff/reports', t('new report from a visitor'), t('new reports from visitors'));
  }
  return items;
}

function NextSteps({ permissions }) {
  const links = permissions.edit_academic_content
    ? [
        { to: '/staff/programs/new', label: t('Add a program') },
        { to: '/staff/curricula/new', label: t('Start a curriculum version') },
        { to: '/staff/subjects/new', label: t('Add a subject') },
        { to: '/staff/careers/new', label: t('Add a career') },
      ]
    : permissions.manage_users
      ? [
          { to: '/staff/accounts', label: t('Manage staff accounts') },
          { to: '/staff/settings', label: t('Edit site settings') },
        ]
      : [];
  if (links.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-2xl">{t('Common tasks')}</h2>
      <ul className="mt-3 flex flex-wrap gap-2">
        {links.map((link) => (
          <li key={link.to}>
            <Link to={link.to} className="btn btn-quiet">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RecentSubmissions({ reviews }) {
  return (
    <section className="mt-10">
      <h2 className="text-2xl">{t('Recent submissions')}</h2>
      {reviews.length === 0 ? (
        <p className="mt-3 text-muted">{t('Nothing has been submitted yet.')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-rule border-y border-rule">
          {reviews.map((review) => (
            <li key={review.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <div className="min-w-0">
                <Link to={`/staff/reviews/${review.id}`} className="link font-bold">
                  <RecordLabel label={review.entity_label} />
                </Link>
                <p className="text-sm text-muted">
                  {review.submitted_by_name
                    ? t('{what}, submitted by {name}', { what: submissionKind(review), name: review.submitted_by_name })
                    : submissionKind(review)}
                </p>
              </div>
              <p className="flex items-center gap-2 text-sm text-muted">
                <StatusTag status={review.status} kind="review" />
                <time dateTime={review.updated_at}>{formatDateTime(review.updated_at)}</time>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard() {
  useTitle(t('Staff overview'));
  const me = useMe().data;
  const site = useSite();
  const result = useStaff('/dashboard');
  return (
    <>
      <StaffHeader title={t('Overview')} />
      {site.data?.has_sample_data && me.permissions.review_submissions && (
        <p className="mb-8 max-w-prose rounded-lg bg-caution-bg px-4 py-3 text-caution">
          {t('The public site still shows example content.')}{' '}
          <Link to="/staff/sample-data" className="font-bold underline">
            {t('See what to replace or confirm')}
          </Link>
        </p>
      )}
      <Async result={result} label={t('Loading the overview')}>
        {({ counts, recent_reviews: recent, permissions }) => {
          const items = attentionItems(counts, permissions);
          return (
            <>
              <section>
                <h2 className="text-2xl">{t('Needs attention')}</h2>
                {items.length === 0 ? (
                  <p className="mt-3 text-muted">{t('Nothing is waiting for you.')}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-rule border-y border-rule">
                    {items.map((item) => (
                      <li key={item.to}>
                        <Link to={item.to} className="group flex items-baseline gap-4 py-3 no-underline">
                          <span className="w-12 text-right font-display text-3xl font-semibold tabular-nums text-navy-900">
                            {item.count}
                          </span>{' '}
                          <span className="text-lg text-ink group-hover:underline">{item.text}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              {permissions.edit_academic_content && <RecentSubmissions reviews={recent} />}
              <NextSteps permissions={permissions} />
            </>
          );
        }}
      </Async>
    </>
  );
}
