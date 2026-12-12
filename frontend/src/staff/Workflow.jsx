import { useState } from 'react';
import { Link } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { useConfirm } from '../lib/confirm.js';
import { formatDate } from '../lib/format.js';
import { t } from '../lib/i18n.js';
import { byAndOn } from './labels.js';
import { isInReview } from './records.js';
import { useStaffAction } from './session.js';
import { ConfirmButton } from './ui.jsx';

/** Sends a record for review, with an optional note for the reviewer. */
function SubmitForReview({ apiPath, label, dirty, action, onChanged }) {
  const [note, setNote] = useState('');
  const confirm = useConfirm();

  async function submit(event) {
    event.preventDefault();
    const sure = await confirm({
      title: t('Submit this for review?'),
      message: t('You cannot edit it again until a content administrator approves it, returns it, or you withdraw it.'),
      confirmLabel: t('Submit for review'),
    });
    if (!sure) return;
    action.mutate(
      { path: `${apiPath}/submit`, body: { summary: note } },
      { onSuccess: () => onChanged(t('Submitted for review. You will see here when it is approved or returned.')) },
    );
  }

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div>
        <label htmlFor="submit-note" className="field-label">
          {t('Note for the reviewer')} <span className="font-normal text-muted">{t('(optional)')}</span>
        </label>
        <textarea
          id="submit-note"
          className="field"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          style={{ minHeight: '4.5rem' }}
        />
      </div>
      <button type="submit" className="btn btn-royal w-full" disabled={dirty || action.isPending}>
        {label}
      </button>
      {dirty && <p className="text-sm text-muted">{t('Save your changes before you submit them.')}</p>}
    </form>
  );
}

/**
 * Where a record stands in the review workflow, and what its editors and
 * content administrators can do next.
 *
 * @param record needs status, open_review and returned_review
 * @param apiPath staff API path of the record, e.g. /programs/<id>
 * @param onChanged (message) → reload the record and show the message
 * @param onDeleted → leave the page after a draft is deleted
 */
export function WorkflowPanel({ record, apiPath, one, me, canEdit, isLive, liveText, archivable, dirty, onChanged, onDeleted, children }) {
  const action = useStaffAction();
  const review = record.open_review;
  const returned = record.returned_review;
  const inReview = isInReview(review);
  const archived = record.status === 'archived';
  const isAdmin = me.permissions.review_submissions;
  const run = (request, message) => action.mutate(request, { onSuccess: () => onChanged(message) });

  let status;
  if (inReview) {
    const submitted =
      review.submitted_by === me.id
        ? t('You submitted this on {date}.', { date: formatDate(review.submitted_at) })
        : `${byAndOn(t('Submitted'), review.submitted_by_name, review.submitted_at)}.`;
    status = `${submitted} ${t('It stays locked until a content administrator finishes the review.')}`;
  } else if (review) {
    status = t('Your changes are saved but not submitted yet. Visitors still see the published version.');
  } else if (archived) {
    status = t('Archived. Visitors cannot see it.');
  } else if (isLive) {
    status = liveText ?? (canEdit ? t('On the public site. Edits you save wait for review before visitors see them.') : t('On the public site.'));
  } else {
    status = t('Only staff can see this {what}. Submit it for review to publish it.', { what: t(one) });
  }

  return (
    <section aria-labelledby="workflow-title" className="rounded-lg border border-rule bg-white p-5">
      <h2 id="workflow-title" className="text-xl">
        {t('Review')}
      </h2>
      <p className="mt-2 text-sm">{status}</p>

      {returned && !review && (
        <Notice tone="danger" className="mt-4">
          <p className="font-bold">{byAndOn(t('Returned for correction'), returned.decided_by_name, returned.decided_at)}</p>
          <p className="mt-1 whitespace-pre-line">{returned.review_notes}</p>
        </Notice>
      )}

      {action.isError && (
        <Notice tone="danger" className="mt-4">
          <p role="alert">{action.error.message}</p>
        </Notice>
      )}

      <div className="mt-4 space-y-4">
        {canEdit && review?.status === 'draft' && (
          <>
            <SubmitForReview apiPath={apiPath} label={t('Submit changes for review')} dirty={dirty} action={action} onChanged={onChanged} />
            <p className="text-sm">
              <Link className="link" to={`/staff/reviews/${review.id}`}>
                {t('Compare with the published version')}
              </Link>
            </p>
            <ConfirmButton
              question={t('Discard these changes?')}
              detail={t('The published version stays as it is. What you changed is lost.')}
              confirmLabel={t('Discard changes')}
              busy={action.isPending}
              onConfirm={() => run({ path: `/reviews/${review.id}/withdraw` }, t('Changes discarded. The form shows the published version again.'))}
            >
              {t('Discard changes')}
            </ConfirmButton>
          </>
        )}

        {inReview && (
          <>
            <Link className="btn btn-quiet w-full" to={`/staff/reviews/${review.id}`}>
              {t('Open the submission')}
            </Link>
            {/* Reviewers return a submission instead, so its editors learn why. */}
            {canEdit && (!isAdmin || review.submitted_by === me.id) && (
              <ConfirmButton
                question={t('Withdraw this from review?')}
                detail={t('You can edit it and submit it again.')}
                confirmLabel={t('Withdraw')}
                busy={action.isPending}
                onConfirm={() => run({ path: `/reviews/${review.id}/withdraw` }, t('Withdrawn from review. You can edit it again.'))}
              >
                {t('Withdraw from review')}
              </ConfirmButton>
            )}
          </>
        )}

        {!review && canEdit && returned?.change_type === 'update' && (
          <button
            type="button"
            className="btn btn-royal w-full"
            disabled={action.isPending || dirty}
            onClick={() =>
              run({ path: `/reviews/${returned.id}/revise` }, t('Your returned changes are back in the form. Correct them, save, and submit again.'))
            }
          >
            {t('Edit the returned changes')}
          </button>
        )}

        {!review && !archived && !isLive && canEdit && (
          <>
            <SubmitForReview apiPath={apiPath} label={t('Submit for review')} dirty={dirty} action={action} onChanged={onChanged} />
            <ConfirmButton
              question={t('Delete this {what}?', { what: t(one) })}
              detail={t('This cannot be undone.')}
              confirmLabel={t('Delete it')}
              busy={action.isPending}
              onConfirm={() => action.mutate({ path: apiPath, method: 'DELETE' }, { onSuccess: onDeleted })}
            >
              {t('Delete this draft')}
            </ConfirmButton>
          </>
        )}

        {archivable && isAdmin && isLive && !review && (
          <ConfirmButton
            question={t('Archive this {what}?', { what: t(one) })}
            detail={t('Visitors will no longer see it. You can restore it later.')}
            confirmLabel={t('Archive it')}
            busy={action.isPending}
            onConfirm={() => run({ path: `${apiPath}/archive` }, t('Archived. Visitors no longer see it.'))}
          >
            {t('Archive')}
          </ConfirmButton>
        )}
        {archivable && isAdmin && archived && (
          <ConfirmButton
            question={t('Restore this {what}?', { what: t(one) })}
            detail={t('It goes back on the public site right away.')}
            confirmLabel={t('Restore it')}
            tone="plain"
            busy={action.isPending}
            onConfirm={() => run({ path: `${apiPath}/restore` }, t('Restored.'))}
          >
            {t('Restore')}
          </ConfirmButton>
        )}
        {children}
      </div>
    </section>
  );
}
