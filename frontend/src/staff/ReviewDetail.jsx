import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { Notice, SampleTag } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { useConfirm } from '../lib/confirm.js';
import { diffWords } from '../lib/diff.js';
import { formatDateTime, formatNumber, formatSchoolYear, formatUnits, plural, semesterLabel, termLabel, yearLabel } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { serverText } from '../lib/serverText.js';
import { CAREER_FIELDS, CURRICULUM_FIELDS, PROGRAM_FIELDS, SUBJECT_FIELDS, readableValue } from './fields.js';
import { ENTITY_LABELS, byAndOn, plainLabel, recordPath, splitLabel, submissionKind } from './labels.js';
import { useMe, useStaff, useStaffAction } from './session.js';
import { ConfirmButton, StaffHeader, StatusTag } from './ui.jsx';

const FIELDS = {
  program: PROGRAM_FIELDS,
  subject: SUBJECT_FIELDS,
  career_pathway: CAREER_FIELDS,
  curriculum_version: CURRICULUM_FIELDS,
};
const IN_REVIEW = ['submitted', 'under_review', 'approved'];

const fieldOf = (review, name) => FIELDS[review.entity_type]?.find((field) => field.name === name);

// ---------------------------------------------------------------------------
// What the submission contains
// ---------------------------------------------------------------------------
function Value({ value }) {
  if (value === null) return <p className="text-muted">{t('Nothing')}</p>;
  if (Array.isArray(value)) {
    return (
      <ul className="list-disc space-y-1 pl-5">
        {value.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    );
  }
  return <p className="whitespace-pre-line">{value}</p>;
}

/** One side of a comparison: the old text with what goes crossed out, or the new one with what is new marked. */
function ComparedText({ before, after, side }) {
  if (Array.isArray(before) || Array.isArray(after)) {
    const items = (side === 'before' ? before : after) ?? [];
    const others = new Set((side === 'before' ? after : before) ?? []);
    if (items.length === 0) return <p className="text-muted">{t('Nothing')}</p>;
    const Mark = side === 'before' ? 'del' : 'ins';
    return (
      <ul className="change-text list-disc space-y-1 pl-5">
        {items.map((item) => (
          <li key={item}>{others.has(item) ? item : <Mark>{item}</Mark>}</li>
        ))}
      </ul>
    );
  }
  const text = side === 'before' ? before : after;
  if (text === null) return <p className="text-muted">{t('Nothing')}</p>;
  const hidden = side === 'before' ? 'added' : 'removed';
  return (
    <p className="change-text whitespace-pre-line">
      {diffWords(before ?? '', after ?? '')
        .filter((part) => part.type !== hidden)
        .map((part, position) => {
          if (part.type === 'same') return part.text;
          const Mark = part.type === 'removed' ? 'del' : 'ins';
          // Parts are never reordered, so their position identifies them.
          return <Mark key={position}>{part.text}</Mark>;
        })}
    </p>
  );
}

/** A changed field's value in words; departments are stored as ids. */
function useReadable(review) {
  const departments = useStaff('/departments');
  return (name, value) => {
    if (name === 'department_id') {
      if (!value) return t('Shared by all departments');
      return departments.data?.find((department) => department.id === value)?.name ?? t('Another department');
    }
    return readableValue(fieldOf(review, name), value);
  };
}

function Changes({ review }) {
  const readable = useReadable(review);
  const open = review.status === 'draft' || IN_REVIEW.includes(review.status);
  return (
    <section>
      <h2 className="text-2xl">{t('What changes')}</h2>
      <div className="mt-3 divide-y divide-rule border-y border-rule">
        {review.changes.map((change) => {
          const before = readable(change.field, open ? change.current : change.before);
          const after = readable(change.field, change.proposed);
          return (
            <section key={change.field} className="py-5">
              <h3 className="text-lg">{t(fieldOf(review, change.field)?.label ?? change.label)}</h3>
              <div className="mt-2 grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <div>
                  <p className="label mb-1">{open ? t('Published now') : t('Before')}</p>
                  <ComparedText before={before} after={after} side="before" />
                </div>
                <div>
                  <p className="label mb-1">{t('Proposed')}</p>
                  <ComparedText before={before} after={after} side="after" />
                </div>
              </div>
              {open && change.changed_since_proposal && (
                <p className="mt-3 text-sm font-bold text-caution">
                  {t('The published text changed after this was written. Publishing replaces it with the proposed text.')}
                </p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}

function RecordFields({ review }) {
  const { entity } = review;
  const rows = [
    entity.department !== undefined && {
      name: 'department',
      label: t('Department'),
      value: entity.department?.name ?? (review.entity_type === 'subject' ? t('Shared by all departments') : null),
    },
    entity.program && { name: 'program', label: t('Program'), value: `${entity.program.program_code}, ${entity.program.program_name}` },
    ...FIELDS[review.entity_type]
      .filter((field) => field.name !== 'department_id' && field.name !== 'display_order')
      .map((field) => ({ name: field.name, label: t(field.label), value: readableValue(field, entity[field.name]) })),
  ].filter(Boolean);
  const filled = rows.filter((row) => row.value !== null);
  const empty = rows.filter((row) => row.value === null && row.name !== 'regulation_note');

  return (
    <section>
      <h2 className="text-2xl">{t('What was written')}</h2>
      <dl className="mt-3 divide-y divide-rule border-y border-rule">
        {filled.map((row) => (
          <div key={row.name} className="grid gap-x-6 gap-y-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="font-bold text-navy-900">{row.label}</dt>
            <dd>
              <Value value={row.value} />
            </dd>
          </div>
        ))}
      </dl>
      {empty.length > 0 && (
        <p className="mt-3 text-sm text-muted">{t('Left blank: {fields}.', { fields: empty.map((row) => row.label.toLowerCase()).join(', ') })}</p>
      )}
    </section>
  );
}

const codes = (items) => items.map((item) => item.subject_code).join(', ');

function Comparison({ comparison, totalUnits }) {
  const { against, added, removed, moved } = comparison;
  const difference = Math.round((totalUnits - comparison.previous_total_units) * 100) / 100;
  const same = added.length + removed.length + moved.length === 0;
  const values = {
    count: formatNumber(Math.abs(difference)),
    after: formatNumber(totalUnits),
    before: formatNumber(comparison.previous_total_units),
  };
  return (
    <section>
      <h2 className="text-2xl">{t('Compared with {version}', { version: against.version_name })}</h2>
      <p className="mt-2">
        {difference === 0 && t('The same total, {units}.', { units: formatUnits(totalUnits) })}
        {difference > 0 && t('{count} more units: {after} instead of {before}.', values)}
        {difference < 0 && t('{count} fewer units: {after} instead of {before}.', values)}
        {same && ` ${t('The same subjects in the same terms.')}`}
      </p>
      <div className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        <SubjectChanges title={t('Added')} items={added} detail={(item) => termLabel(item.year_level, item.semester)} />
        <SubjectChanges title={t('Removed')} items={removed} detail={(item) => t('Was in {term}', { term: termLabel(item.year_level, item.semester) })} />
        <SubjectChanges
          title={t('Moved')}
          items={moved}
          detail={(item) =>
            t('From {before} to {after}', {
              before: termLabel(item.previous_year_level, item.previous_semester),
              after: termLabel(item.year_level, item.semester),
            })
          }
        />
      </div>
    </section>
  );
}

function SubjectChanges({ title, items, detail }) {
  if (items.length === 0) return null;
  return (
    <div>
      <h3 className="text-lg">
        {title} ({items.length})
      </h3>
      <ul className="mt-1 space-y-1.5">
        {items.map((item) => (
          <li key={item.subject_id}>
            <span className="font-bold">{item.subject_code}</span> {item.subject_name}
            <p className="text-sm text-muted">{detail(item)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CurriculumContents({ review }) {
  const { curriculum, entity } = review;
  const added = new Set(curriculum.comparison?.added.map((item) => item.subject_id));
  const moved = new Set(curriculum.comparison?.moved.map((item) => item.subject_id));
  return (
    <>
      {curriculum.warnings.length > 0 && (
        <Notice tone="caution">
          <p className="font-bold">{t('Check these first')}</p>
          <ul className="mt-1 list-disc pl-5">
            {curriculum.warnings.map((warning) => (
              <li key={warning}>{serverText(warning)}</li>
            ))}
          </ul>
        </Notice>
      )}
      <p className="text-lg">
        {t('{units} in {subjects}, from school year {year}.', {
          units: formatUnits(curriculum.total_units),
          subjects: plural(curriculum.subject_count, 'subject'),
          year: formatSchoolYear(entity.effective_school_year),
        })}
        {entity.approval_reference && ` ${t('Approval reference: {reference}', { reference: entity.approval_reference })}`}
      </p>
      {curriculum.comparison && <Comparison comparison={curriculum.comparison} totalUnits={curriculum.total_units} />}
      {curriculum.years.map((year) => (
        <section key={year.year_level}>
          <h2 className="text-2xl">{yearLabel(year.year_level)}</h2>
          {year.terms.map((term) => (
            <div key={term.semester} className="mt-4">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-lg">{semesterLabel(term.semester)}</h3>
                <p className="text-sm text-muted">{formatUnits(term.total_units)}</p>
              </div>
              <div className="overflow-x-auto">
                <table className="curriculum-table mt-1">
                  <caption className="sr-only">
                    {termLabel(year.year_level, term.semester)}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="w-24">
                        {t('Code')}
                      </th>
                      <th scope="col">{t('Subject')}</th>
                      <th scope="col" className="w-16">
                        {t('Units')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {term.subjects.map((subject) => (
                      <tr key={subject.entry_id}>
                        <td className="font-extrabold whitespace-nowrap text-navy-900">{subject.subject_code}</td>
                        <td>
                          <div className="tagged">
                            <span>{subject.subject_name}</span>
                            {added.has(subject.subject_id) && <span className="tag tag-ok">{t('Added')}</span>}
                            {moved.has(subject.subject_id) && <span className="tag">{t('Moved')}</span>}
                          </div>
                          {(subject.prerequisites.length > 0 || subject.corequisites.length > 0) && (
                            <p className="text-sm text-muted">
                              {subject.prerequisites.length > 0 && `${t('Take first: {subjects}.', { subjects: codes(subject.prerequisites) })} `}
                              {subject.corequisites.length > 0 && t('Take together: {subjects}.', { subjects: codes(subject.corequisites) })}
                            </p>
                          )}
                        </td>
                        <td className="tabular-nums">{formatNumber(subject.units)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function Contents({ review }) {
  if (review.entity_missing) {
    return <p className="text-muted">{t('This record was deleted after the submission was made.')}</p>;
  }
  if (review.changes) return <Changes review={review} />;
  if (review.curriculum) return <CurriculumContents review={review} />;
  return <RecordFields review={review} />;
}

// ---------------------------------------------------------------------------
// What can be done with it
// ---------------------------------------------------------------------------
function Approval({ review, action, run }) {
  const [notes, setNotes] = useState('');
  const [problem, setProblem] = useState(null);
  const confirm = useConfirm();

  async function approve() {
    const sure = await confirm({
      title: t('Approve this submission?'),
      message: t('This says that you checked it against the official records. Visitors see it only after it is published.'),
      confirmLabel: t('Approve'),
    });
    if (sure) run(`/reviews/${review.id}/approve`, { notes: notes.trim() || null }, t('Approved. Publish it when visitors should see it.'));
  }

  async function giveBack() {
    if (notes.trim().length < 5) {
      setProblem(t('Say what needs to be corrected, so the department can fix it.'));
      document.getElementById('review-notes')?.focus();
      return;
    }
    const sure = await confirm({
      title: t('Return this for correction?'),
      message: t('The department gets your notes and can edit it again.'),
      confirmLabel: t('Return it'),
    });
    if (sure) run(`/reviews/${review.id}/reject`, { notes: notes.trim() }, t('Returned to the department with your notes.'));
  }

  return (
    <div className="space-y-4">
      {review.status === 'submitted' && (
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          disabled={action.isPending}
          onClick={() => run(`/reviews/${review.id}/start`, {}, t('Others can now see that you are reviewing this.'))}
        >
          {t('I am reviewing this')}
        </button>
      )}
      <div>
        <label htmlFor="review-notes" className="field-label">
          {t('Notes for the department')}
        </label>
        <textarea
          id="review-notes"
          className="field"
          rows={4}
          maxLength={2000}
          value={notes}
          aria-invalid={problem ? 'true' : undefined}
          aria-describedby={problem ? 'review-notes-hint review-notes-error' : 'review-notes-hint'}
          onChange={(event) => {
            setNotes(event.target.value);
            setProblem(null);
          }}
        />
        <p id="review-notes-hint" className="field-hint">
          {t('Needed when you return it.')}
        </p>
        {problem && (
          <p id="review-notes-error" className="field-error">
            {problem}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {review.status !== 'approved' && (
          <button
            type="button"
            className="btn btn-royal"
            disabled={action.isPending}
            onClick={approve}
          >
            {t('Approve')}
          </button>
        )}
        <button type="button" className="btn btn-quiet" disabled={action.isPending} onClick={giveBack}>
          {t('Return for correction')}
        </button>
      </div>
    </div>
  );
}

function Publishing({ review, action, run }) {
  const [archivePrevious, setArchivePrevious] = useState(false);
  const previous = review.curriculum?.comparison?.against;
  const confirm = useConfirm();

  async function publish() {
    const sure = await confirm({
      title: t('Publish this now?'),
      message: (
        <>
          <p>{t('Everyone who visits OMSU-GUIDE sees it right away.')}</p>
          {previous && archivePrevious && <p>{t('{version} is archived at the same time.', { version: previous.version_name })}</p>}
        </>
      ),
      confirmLabel: t('Publish'),
    });
    if (sure) run(`/reviews/${review.id}/publish`, { archive_previous: archivePrevious }, t('Published. Visitors can see it now.'));
  }

  return (
    <div className="space-y-4">
      {previous && (
        <div>
          <label className="flex items-start gap-3">
            <input type="checkbox" className="check mt-1 shrink-0" checked={archivePrevious} onChange={(event) => setArchivePrevious(event.target.checked)} />
            <span className="font-bold text-navy-900">{t('Archive {version}', { version: previous.version_name })}</span>
          </label>
          <p className="field-hint">{t('Leave this unchecked while students still follow the older curriculum.')}</p>
        </div>
      )}
      <button
        type="button"
        className="btn btn-royal w-full"
        disabled={action.isPending}
        onClick={publish}
      >
        {t('Publish')}
      </button>
    </div>
  );
}

function statusText(review) {
  switch (review.status) {
    case 'draft':
      return t('These changes are saved but not submitted yet.');
    case 'submitted':
      return `${byAndOn(t('Submitted'), review.submitted_by_name, review.submitted_at)}. ${t('A content administrator reviews it next.')}`;
    case 'under_review':
      return t('{name} is reviewing this.', { name: review.reviewer_name ?? t('A content administrator') });
    case 'approved':
      return `${byAndOn(t('Approved'), review.decided_by_name, review.decided_at)}. ${t('Visitors will see it once it is published.')}`;
    case 'rejected':
      return `${byAndOn(t('Returned'), review.decided_by_name, review.decided_at)}.`;
    case 'published':
      return `${byAndOn(t('Published'), review.published_by_name, review.published_at)}.`;
    case 'withdrawn':
      return t('Withdrawn. It is no longer in review.');
    default:
      return '';
  }
}

function Decision({ review, me, action, run }) {
  const isReviewer = me.permissions.review_submissions;
  const own = review.submitted_by === me.id;
  const inReview = IN_REVIEW.includes(review.status);
  const canDecide = isReviewer && inReview && !own;
  const canPublish = isReviewer && review.status === 'approved';
  const canWithdraw = inReview && me.permissions.edit_academic_content && (own || !isReviewer);
  const what = t(ENTITY_LABELS[review.entity_type]).toLowerCase();

  return (
    <section aria-labelledby="decision-title" className="rounded-lg border border-rule bg-white p-5">
      <h2 id="decision-title" className="text-xl">
        {canDecide || canPublish ? t('Your decision') : t('Review')}
      </h2>
      <p className="mt-2">{statusText(review)}</p>
      {review.review_notes && ['approved', 'rejected', 'published'].includes(review.status) && (
        <div className="mt-3">
          <p className="label">{t('Reviewer’s notes')}</p>
          <p className="whitespace-pre-line">{review.review_notes}</p>
        </div>
      )}
      {isReviewer && own && inReview && review.status !== 'approved' && (
        <Notice className="mt-4">
          <p>{t('You submitted this, so another content administrator has to review it.')}</p>
        </Notice>
      )}
      {action.isError && (
        <Notice tone="danger" className="mt-4">
          <p role="alert">{action.error.message}</p>
        </Notice>
      )}
      <div className="mt-5 space-y-6">
        {canPublish && <Publishing review={review} action={action} run={run} />}
        {canDecide && <Approval review={review} action={action} run={run} />}
        {canWithdraw && (
          <ConfirmButton
            question={t('Withdraw this from review?')}
            detail={t('You can edit it and submit it again.')}
            confirmLabel={t('Withdraw')}
            busy={action.isPending}
            onConfirm={() => run(`/reviews/${review.id}/withdraw`, undefined, t('Withdrawn from review.'))}
          >
            {t('Withdraw from review')}
          </ConfirmButton>
        )}
        {!review.entity_missing && (
          <p>
            <Link to={recordPath(review.entity_type, review.entity_id)} className="link">
              {review.status === 'draft' || review.status === 'rejected' ? t('Open the {what} to edit it', { what }) : t('Open the {what}', { what })}
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}

const HISTORY_LABELS = {
  draft: msg('Saved as a draft'),
  submitted: msg('Submitted for review'),
  under_review: msg('Review started'),
  approved: msg('Approved'),
  rejected: msg('Returned for correction'),
  published: msg('Published'),
  withdrawn: msg('Withdrawn'),
};

function History({ items }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="text-xl">{t('History')}</h2>
      <ol className="mt-2 divide-y divide-rule border-y border-rule">
        {items.map((item) => (
          <li key={item.id} className="py-2.5">
            <p className="font-bold text-navy-900">{t(HISTORY_LABELS[item.status] ?? item.label)}</p>
            <p className="text-sm text-muted">
              {item.by ? `${item.by}, ` : ''}
              <time dateTime={item.at}>{formatDateTime(item.at)}</time>
            </p>
            {item.notes && <p className="mt-1 text-sm whitespace-pre-line">{item.notes}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Review({ review }) {
  useTitle(plainLabel(review.entity_label));
  const me = useMe().data;
  // Lives here rather than in the panels, which start over when the status changes.
  const action = useStaffAction();
  const [message, setMessage] = useState(null);
  const { code, name } = splitLabel(review.entity_label);

  function run(path, body, done) {
    setMessage(null);
    action.mutate({ path, body }, { onSuccess: () => setMessage(done) });
  }

  return (
    <>
      <StaffHeader
        title={name}
        back={{ to: '/staff/reviews', label: t('All submissions') }}
        tags={
          <>
            {code && <span className="font-extrabold text-navy-900">{code}</span>}
            <span>{submissionKind(review)}</span>
            <StatusTag status={review.status} kind="review" />
            <SampleTag show={review.is_sample} />
          </>
        }
      />
      {message && (
        <Notice tone="ok" className="mb-6">
          <p role="status">{message}</p>
        </Notice>
      )}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          {review.summary && (
            <div className="plain-words">
              <p className="label">{t('Note from {name}', { name: review.submitted_by_name ?? review.created_by_name ?? t('the department') })}</p>
              <p className="mt-1 whitespace-pre-line">{review.summary}</p>
            </div>
          )}
          <Contents review={review} />
        </div>
        <aside className="space-y-8 xl:sticky xl:top-[calc(var(--header-height,0px)+1.5rem)] xl:self-start">
          <Decision key={review.status} review={review} me={me} action={action} run={run} />
          <History items={review.history} />
        </aside>
      </div>
    </>
  );
}

export default function ReviewDetail() {
  const { id } = useParams();
  const result = useStaff(`/reviews/${id}`);
  return (
    <Async result={result} label={t('Loading the submission')} notFoundTitle={t('This submission was not found')}>
      {(review) => <Review key={id} review={review} />}
    </Async>
  );
}
