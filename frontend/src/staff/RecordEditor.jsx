import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { formatSchoolYear, yearLabel } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { CAREER_PROGRAM_FIELD } from './fields.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { RECORDS, canEditFor, isInReview, pendingChanges, toChoices } from './records.js';
import { useMe, useStaff, useStaffAction } from './session.js';
import { FormError, FormFields, SampleNotice, Saved, StaffHeader, StatusTag } from './ui.jsx';
import { WorkflowPanel } from './Workflow.jsx';

/** Options of the department and program selects. */
function useChoices() {
  const departments = useStaff('/departments');
  const programs = useStaff('/programs');
  return {
    department_id: toChoices(
      departments.data?.filter((department) => department.is_active),
      (department) => `${department.name} (${department.code})`,
    ),
    program_id: toChoices(
      programs.data?.filter((program) => program.status !== 'archived'),
      (program) => `${program.program_code}, ${program.program_name}`,
    ),
  };
}

/** Representatives work in their own department, so they never choose one. */
const fieldsFor = (config, me) =>
  me.role === 'department_rep' ? config.fields.filter((field) => field.name !== 'department_id') : config.fields;

const allLabel = (config) => t('All {what}', { what: t(config.title).toLowerCase() });

function NewRecord({ kind }) {
  const config = RECORDS[kind];
  const heading = t('New {what}', { what: t(config.one) });
  useTitle(heading);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const me = useMe().data;
  const choices = useChoices();
  const action = useStaffAction();
  const [errors, setErrors] = useState({});
  const isCareer = kind === 'career_pathway';
  const fields = [...(isCareer ? [CAREER_PROGRAM_FIELD] : []), ...fieldsFor(config, me)];
  const programId = params.get('program_id');
  const form = useRecordForm(fields, isCareer && programId ? { program_id: programId } : null);
  useUnsavedWarning(form.dirty);

  function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(fields, missing, 'new');
      return;
    }
    const body = form.payload();
    if (me.role === 'department_rep' && !isCareer) body.department_id = me.department_id;
    action.mutate(
      { path: config.api, body },
      {
        onSuccess: ({ data }) => navigate(`${config.path}/${data.id}`, { state: { saved: true, message: t('Draft saved.') } }),
        onError: (error) => focusFirstError(fields, fieldErrors(error), 'new'),
      },
    );
  }

  return (
    <>
      <StaffHeader
        title={heading}
        back={{ to: config.path, label: allLabel(config) }}
        intro={t('It starts as a draft that only staff can see. When it is ready, submit it for review.')}
      />
      <form noValidate onSubmit={submit} className="max-w-3xl">
        <FormFields
          fields={fields}
          form={form}
          errors={{ ...fieldErrors(action.error), ...errors }}
          choices={choices}
          disabled={action.isPending}
          idPrefix="new"
        />
        <FormError error={action.error} fields={fields} />
        <div className="form-actions">
          <button type="submit" className="btn btn-royal" disabled={action.isPending}>
            {action.isPending ? t('Saving…') : t('Save draft')}
          </button>
          <Link to={config.path} className="btn btn-quiet">
            {t('Cancel')}
          </Link>
        </div>
      </form>
    </>
  );
}

function EditRecord({ kind, record, message, onReload }) {
  const config = RECORDS[kind];
  const heading = config.heading(record);
  useTitle(heading);
  const navigate = useNavigate();
  const me = useMe().data;
  const choices = useChoices();
  const save = useStaffAction();
  const verify = useStaffAction();
  const [errors, setErrors] = useState({});
  const [savedMessage, setSavedMessage] = useState(null);

  const canEdit = canEditFor(me, config.departmentOf(record));
  const editable = canEdit && !isInReview(record.open_review) && record.status !== 'archived';
  const live = config.isLive(record);
  const fields = fieldsFor(config, me);
  const form = useRecordForm(fields, { ...record, ...pendingChanges(record) });
  useUnsavedWarning(editable && form.dirty);

  function submit(event) {
    event.preventDefault();
    setSavedMessage(null);
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(fields, missing, 'record');
      return;
    }
    const sent = form.values;
    save.mutate(
      { path: `${config.api}/${record.id}`, method: 'PATCH', body: form.changes() },
      {
        onSuccess: ({ meta }) => {
          form.markSaved(sent);
          setSavedMessage(meta?.mode === 'change_request' ? t('Saved. Submit the changes when they are ready.') : t(meta?.message ?? msg('Saved.')));
        },
        onError: (error) => focusFirstError(fields, fieldErrors(error), 'record'),
      },
    );
  }

  return (
    <>
      <StaffHeader
        title={heading}
        back={{ to: config.path, label: allLabel(config) }}
        tags={
          <>
            {config.code(record) && <span className="font-extrabold text-navy-900">{config.code(record)}</span>}
            <StatusTag status={record.status} />
            {record.open_review && <StatusTag status={record.open_review.status} kind="review" />}
          </>
        }
        actions={
          live && (
            <a href={config.publicPath(record)} target="_blank" rel="noopener" className="btn btn-quiet btn-sm">
              {t('View on the site')} <ExternalLink size={15} aria-hidden="true" />
              <span className="sr-only">{t('(opens in a new tab)')}</span>
            </a>
          )
        }
      />
      <SampleNotice
        show={record.is_sample}
        canVerify={me.permissions.review_submissions}
        busy={verify.isPending}
        error={verify.error}
        onVerify={() => verify.mutate({ path: '/sample-data/verify', body: { table: config.sampleTable, id: record.id } })}
      />
      {message && (
        <Notice tone="ok" className="mb-6">
          <p role="status">{message}</p>
        </Notice>
      )}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <form noValidate onSubmit={submit} className="max-w-3xl">
          <FormFields
            fields={fields}
            form={form}
            errors={{ ...fieldErrors(save.error), ...errors }}
            choices={choices}
            disabled={!editable || save.isPending}
            idPrefix="record"
          />
          <FormError error={save.error} fields={fields} />
          {editable && (
            <div className="form-actions">
              <button type="submit" className="btn btn-royal" disabled={!form.dirty || save.isPending}>
                {save.isPending ? t('Saving…') : live ? t('Save changes') : t('Save draft')}
              </button>
              <Saved>{form.dirty ? null : savedMessage}</Saved>
            </div>
          )}
        </form>
        <aside className="space-y-6 xl:sticky xl:top-[calc(var(--header-height,0px)+1.5rem)] xl:self-start">
          <WorkflowPanel
            record={record}
            apiPath={`${config.api}/${record.id}`}
            one={config.one}
            me={me}
            canEdit={canEdit}
            isLive={live}
            archivable={config.archivable}
            dirty={editable && form.dirty}
            onChanged={onReload}
            onDeleted={() => navigate(config.path, { state: { saved: true, message: t('Draft deleted.') } })}
          />
          {kind === 'program' && <ProgramRelated program={record} canEdit={canEdit} />}
          {kind === 'subject' && <SubjectPlacements subject={record} />}
        </aside>
      </div>
    </>
  );
}

function RelatedList({ title, items, emptyText, add }) {
  return (
    <section>
      <h2 className="text-xl">{title}</h2>
      {items.length > 0 ? (
        <ul className="mt-2 divide-y divide-rule border-y border-rule">
          {items.map((item) => (
            <li key={item.id} className="py-2.5">
              <Link to={item.to} className="link font-bold">
                {item.label}
              </Link>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                {item.detail && <span>{item.detail}</span>}
                <StatusTag status={item.status} />
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">{emptyText}</p>
      )}
      {add && (
        <p className="mt-2 text-sm">
          <Link to={add.to} className="link">
            {add.label}
          </Link>
        </p>
      )}
    </section>
  );
}

function ProgramRelated({ program, canEdit }) {
  return (
    <>
      <RelatedList
        title={t('Curricula')}
        emptyText={t('This program has no curriculum yet.')}
        items={(program.curriculum_versions ?? []).map((version) => ({
          id: version.id,
          to: `/staff/curricula/${version.id}`,
          label: version.version_name,
          detail: formatSchoolYear(version.effective_school_year),
          status: version.status,
        }))}
        add={canEdit ? { to: `/staff/curricula/new?program_id=${program.id}`, label: t('Add a curriculum version') } : null}
      />
      <RelatedList
        title={t('Careers')}
        emptyText={t('No careers are listed yet.')}
        items={(program.careers ?? []).map((career) => ({
          id: career.id,
          to: `/staff/careers/${career.id}`,
          label: career.career_title,
          detail: career.industry,
          status: career.status,
        }))}
        add={canEdit ? { to: `/staff/careers/new?program_id=${program.id}`, label: t('Add a career') } : null}
      />
    </>
  );
}

function SubjectPlacements({ subject }) {
  const items = (subject.curricula ?? []).map((row) => ({
    id: row.id,
    to: `/staff/curricula/${row.version.id}`,
    label: `${row.version.program?.program_code ?? ''} ${row.version.version_name}`.trim(),
    detail: yearLabel(row.year_level),
    status: row.version.status,
  }));
  return (
    <RelatedList title={t('Used in')} emptyText={t('No curriculum uses this subject yet.')} items={items} />
  );
}

function ExistingRecord({ kind, id }) {
  const config = RECORDS[kind];
  const what = t(config.one);
  const result = useStaff(`${config.api}/${id}`);
  // A new key starts the form again from the record, after the review panel changes it.
  const [view, setView] = useState({ key: 0, message: null });
  return (
    <Async result={result} label={t('Loading the {what}', { what })} notFoundTitle={t('This {what} was not found', { what })}>
      {(record) => (
        <EditRecord
          key={view.key}
          kind={kind}
          record={record}
          message={view.message}
          onReload={(message) => setView((current) => ({ key: current.key + 1, message }))}
        />
      )}
    </Async>
  );
}

export function RecordEditor({ kind }) {
  const { id } = useParams();
  return id ? <ExistingRecord key={id} kind={kind} id={id} /> : <NewRecord kind={kind} />;
}
