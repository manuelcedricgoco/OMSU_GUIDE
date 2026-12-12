import { ArrowDown, ArrowUp, ExternalLink, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Fragment, useId, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm, useDiscard } from '../lib/confirm.js';
import {
  CATEGORY_LABELS,
  SEMESTER_ORDER,
  categoryLabel,
  formatNumber,
  formatSchoolYear,
  formatUnits,
  semesterLabel,
  termLabel,
  yearLabel,
} from '../lib/format.js';
import { useDebounced, useTitle } from '../lib/hooks.js';
import { msg, rich, t } from '../lib/i18n.js';
import { serverText } from '../lib/serverText.js';
import { CURRICULUM_FIELDS } from './fields.js';
import { focusFirstError, useRecordForm, useUnsavedWarning } from './form.js';
import { canEditFor, toChoices } from './records.js';
import { staffRequest } from './request.js';
import { useMe, useStaff, useStaffAction, useStaffTask } from './session.js';
import { ConfirmButton, FormError, FormFields, SampleNotice, Saved, StaffHeader, StatusTag } from './ui.jsx';
import { WorkflowPanel } from './Workflow.jsx';

const YEARS = [1, 2, 3, 4, 5, 6];
const TERMS = Object.keys(SEMESTER_ORDER);
const CATEGORY_CHOICES = Object.entries(CATEGORY_LABELS);

const entriesOf = (version) =>
  version.years.flatMap((year) =>
    year.terms.flatMap((term) => term.subjects.map((subject) => ({ ...subject, year_level: year.year_level, semester: term.semester }))),
  );
const termRank = (entry) => entry.year_level * 10 + SEMESTER_ORDER[entry.semester];

// ---------------------------------------------------------------------------
// Adding subjects
// ---------------------------------------------------------------------------
function SubjectSearch({ autoFocus, onPick, taken }) {
  const id = useId();
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  const searching = query.length >= 2;
  const result = useStaff('/subjects', { q: query, page_size: 8 }, { enabled: searching, keepPrevious: true });

  return (
    <div>
      <label htmlFor={id} className="field-label">
        {t('Subject')}
      </label>
      <input
        id={id}
        autoFocus={autoFocus}
        className="field"
        type="search"
        autoComplete="off"
        placeholder={t('Type a code or title, for example IT 201')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {searching && result.data && (
        <ul className="mt-2 max-h-72 divide-y divide-rule overflow-y-auto rounded-lg border border-rule bg-white">
          {result.data.map((subject) => {
            const added = taken.has(subject.id);
            return (
              <li key={subject.id}>
                <button
                  type="button"
                  className="flex w-full flex-wrap items-baseline gap-x-3 px-3 py-2 text-left hover:bg-sky-50 disabled:opacity-60"
                  disabled={added}
                  onClick={() => {
                    setText('');
                    onPick(subject);
                  }}
                >
                  <span className="font-extrabold text-navy-900">{subject.subject_code}</span>
                  <span className="min-w-0 flex-1">{subject.subject_name}</span>
                  <span className="text-sm text-muted">
                    {added ? t('Already in this curriculum') : formatUnits(subject.units)}
                  </span>
                  {subject.status === 'draft' && <StatusTag status="draft" />}
                </button>
              </li>
            );
          })}
          {result.data.length === 0 && (
            <li className="px-3 py-3 text-sm text-muted">
              {rich('No subject matches. <a>Add it to the subject list</a> first.', {
                a: (text) => (
                  <Link to="/staff/subjects/new" className="link">
                    {text}
                  </Link>
                ),
              })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function TermSelects({ year, semester, onChange, disabled, idPrefix }) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-year`} className="field-label">
          {t('Year')}
        </label>
        <select
          id={`${idPrefix}-year`}
          className="field"
          value={year}
          disabled={disabled}
          onChange={(event) => onChange({ year_level: Number(event.target.value) })}
        >
          {YEARS.map((value) => (
            <option key={value} value={value}>
              {yearLabel(value)}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-term`} className="field-label">
          {t('Term')}
        </label>
        <select id={`${idPrefix}-term`} className="field" value={semester} disabled={disabled} onChange={(event) => onChange({ semester: event.target.value })}>
          {TERMS.map((value) => (
            <option key={value} value={value}>
              {semesterLabel(value)}
            </option>
          ))}
        </select>
      </div>
    </>
  );
}

function AddSubject({ versionId, taken }) {
  const [subject, setSubject] = useState(null);
  const [place, setPlace] = useState({ year_level: 1, semester: 'first' });
  const [added, setAdded] = useState(null);
  // After the first subject is chosen, the search box takes the keyboard whenever it comes back.
  const [started, setStarted] = useState(false);
  const action = useStaffAction();

  function submit(event) {
    event.preventDefault();
    if (!subject) return;
    action.mutate(
      { path: `/curricula/${versionId}/entries`, body: { subject_id: subject.id, ...place } },
      {
        onSuccess: () => {
          setAdded(t('{code} added to {term}.', { code: subject.subject_code, term: termLabel(place.year_level, place.semester) }));
          setSubject(null);
        },
      },
    );
  }

  return (
    <section aria-labelledby="add-subject" className="rounded-lg border border-rule bg-white p-5">
      <h2 id="add-subject" className="text-xl">
        {t('Add a subject')}
      </h2>
      <form onSubmit={submit} className="mt-4 space-y-4">
        {subject ? (
          <div>
            <p className="field-label">{t('Subject')}</p>
            <p className="flex items-center justify-between gap-3 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2">
              <span>
                <span className="font-extrabold text-navy-900">{subject.subject_code}</span> {subject.subject_name}
              </span>
              <button type="button" className="icon-btn text-navy-900 hover:bg-sky-100" aria-label={t('Choose another subject')} onClick={() => setSubject(null)}>
                <X size={18} aria-hidden="true" />
              </button>
            </p>
          </div>
        ) : (
          <SubjectSearch
            autoFocus={started}
            taken={taken}
            onPick={(picked) => {
              setSubject(picked);
              setAdded(null);
              setStarted(true);
              document.getElementById('add-year')?.focus();
            }}
          />
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TermSelects
            idPrefix="add"
            year={place.year_level}
            semester={place.semester}
            onChange={(change) => setPlace((current) => ({ ...current, ...change }))}
          />
        </div>
        {action.isError && (
          <Notice tone="danger">
            <p role="alert">{action.error.message}</p>
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" className="btn btn-royal" disabled={!subject || action.isPending}>
            <Plus size={18} aria-hidden="true" /> {t('Add to curriculum')}
          </button>
          <Saved>{added}</Saved>
        </div>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------------------
// One subject's place and requisites
// ---------------------------------------------------------------------------
function RequisiteEditor({ versionId, entry, entries, disabled }) {
  const id = useId();
  const action = useStaffAction();
  const [type, setType] = useState('prerequisite');
  const [subjectId, setSubjectId] = useState('');
  const rank = termRank(entry);
  const linked = new Set([...entry.prerequisites, ...entry.corequisites].map((item) => item.subject_id));
  const candidates = entries.filter(
    (other) =>
      other.entry_id !== entry.entry_id &&
      !linked.has(other.subject_id) &&
      (type === 'prerequisite' ? termRank(other) < rank : termRank(other) === rank),
  );

  const current = [
    ...entry.prerequisites.map((item) => ({ ...item, kind: t('Take first') })),
    ...entry.corequisites.map((item) => ({ ...item, kind: t('Take together') })),
  ];

  return (
    <fieldset disabled={disabled} className="rounded-lg border border-rule p-4">
      <legend className="px-1 font-bold text-navy-900">{t('Subjects to take first or together')}</legend>
      {current.length > 0 ? (
        <ul className="space-y-1.5">
          {current.map((item) => (
            <li key={item.requisite_id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="w-28 text-sm text-muted">{item.kind}</span>
              <span className="min-w-0 flex-1">
                <span className="font-bold">{item.subject_code}</span> {item.subject_name}
              </span>
              <ConfirmButton
                className="link cursor-pointer text-sm"
                question={t('Remove {code} from this list?', { code: item.subject_code })}
                detail={t('It stays in the curriculum. {code} no longer asks for it.', { code: entry.subject_code })}
                confirmLabel={t('Remove it')}
                busy={action.isPending}
                onConfirm={() => action.mutate({ path: `/curricula/${versionId}/requisites/${item.requisite_id}`, method: 'DELETE' })}
              >
                {t('Remove')} <span className="sr-only">{item.subject_code}</span>
              </ConfirmButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{t('Nothing yet.')}</p>
      )}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-36">
          <label htmlFor={`${id}-type`} className="field-label">
            {t('Kind')}
          </label>
          <select
            id={`${id}-type`}
            className="field"
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setSubjectId('');
            }}
          >
            <option value="prerequisite">{t('Take first')}</option>
            <option value="corequisite">{t('Take together')}</option>
          </select>
        </div>
        <div className="min-w-0 flex-1 basis-60">
          <label htmlFor={`${id}-subject`} className="field-label">
            {t('Subject')}
          </label>
          <select id={`${id}-subject`} className="field" value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
            <option value="">
              {candidates.length > 0
                ? t('Choose a subject')
                : type === 'prerequisite'
                  ? t('No subject in an earlier term')
                  : t('No other subject in this term')}
            </option>
            {candidates.map((other) => (
              <option key={other.entry_id} value={other.subject_id}>
                {other.subject_code}, {other.subject_name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={!subjectId || action.isPending}
          onClick={() =>
            action.mutate(
              {
                path: `/curricula/${versionId}/entries/${entry.entry_id}/requisites`,
                body: { prerequisite_subject_id: subjectId, requisite_type: type },
              },
              { onSuccess: () => setSubjectId('') },
            )
          }
        >
          {t('Add')}
        </button>
      </div>
      {action.isError && (
        <p role="alert" className="field-error">
          {action.error.message}
        </p>
      )}
    </fieldset>
  );
}

function EntryEditor({ versionId, entry, entries, onClose }) {
  const id = useId();
  const action = useStaffAction();
  const [place, setPlace] = useState({ year_level: entry.year_level, semester: entry.semester });
  const [category, setCategory] = useState(entry.category ?? 'other');
  const [notes, setNotes] = useState(entry.notes ?? '');
  const path = `/curricula/${versionId}/entries/${entry.entry_id}`;

  function submit(event) {
    event.preventDefault();
    const body = {};
    if (place.year_level !== entry.year_level) body.year_level = place.year_level;
    if (place.semester !== entry.semester) body.semester = place.semester;
    if (category !== (entry.category ?? 'other')) body.subject_category = category;
    if (notes.trim() !== (entry.notes ?? '')) body.notes = notes;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    action.mutate({ path, method: 'PATCH', body }, { onSuccess: onClose });
  }

  return (
    <div className="space-y-5 rounded-lg bg-white p-4 ring-1 ring-rule sm:p-5">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <TermSelects
            idPrefix={id}
            year={place.year_level}
            semester={place.semester}
            onChange={(change) => setPlace((current) => ({ ...current, ...change }))}
          />
          <div>
            <label htmlFor={`${id}-category`} className="field-label">
              {t('Category')}
            </label>
            <select id={`${id}-category`} className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORY_CHOICES.map(([value, label]) => (
                <option key={value} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor={`${id}-notes`} className="field-label">
            {t('Note')} <span className="font-normal text-muted">{t('(optional)')}</span>
          </label>
          <input
            id={`${id}-notes`}
            className="field"
            maxLength={500}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder={t('For example: offered only in even years')}
          />
        </div>
        {action.isError && (
          <Notice tone="danger">
            <p role="alert">{action.error.message}</p>
          </Notice>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn btn-sm" disabled={action.isPending}>
            {action.isPending ? t('Saving…') : t('Save')}
          </button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={onClose}>
            {t('Close')}
          </button>
          <div className="ml-auto">
            <ConfirmButton
              question={t('Remove {code} from this curriculum?', { code: entry.subject_code })}
              detail={t('The subject itself is kept, so you can add it again.')}
              confirmLabel={t('Remove it')}
              busy={action.isPending}
              onConfirm={() => action.mutate({ path, method: 'DELETE' }, { onSuccess: onClose })}
            >
              <Trash2 size={16} aria-hidden="true" /> {t('Remove')}
            </ConfirmButton>
          </div>
        </div>
      </form>
      <RequisiteEditor versionId={versionId} entry={entry} entries={entries} disabled={action.isPending} />
    </div>
  );
}

function RequisiteText({ entry }) {
  const codes = (items) => items.map((item) => item.subject_code).join(', ');
  return (
    <>
      {entry.prerequisites.length > 0 && <span>{t('Take first: {subjects}.', { subjects: codes(entry.prerequisites) })} </span>}
      {entry.corequisites.length > 0 && <span>{t('Take together: {subjects}.', { subjects: codes(entry.corequisites) })} </span>}
      {entry.notes && <span>{entry.notes}</span>}
    </>
  );
}

function TermTable({ versionId, year, term, entries, editable, onReorder, reordering }) {
  const [openId, setOpenId] = useState(null);
  const rows = term.subjects.map((subject) => ({ ...subject, year_level: year.year_level, semester: term.semester }));

  return (
    <div className="overflow-x-auto">
      <table className="curriculum-table entry-table mt-2">
        <caption className="sr-only">
          {yearLabel(year.year_level)}, {semesterLabel(term.semester)}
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
            {editable && (
              <th scope="col" className="w-36">
                <span className="sr-only">{t('Change')}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((entry, position) => {
            const open = openId === entry.entry_id;
            return (
              <Fragment key={entry.entry_id}>
                <tr className={open ? 'row-selected' : undefined}>
                  <td className="font-extrabold whitespace-nowrap text-navy-900">{entry.subject_code}</td>
                  <td>
                    <div className="tagged">
                      <Link to={`/staff/subjects/${entry.subject_id}`} className="link">
                        {entry.subject_name}
                      </Link>
                      {entry.category && !['core', 'major'].includes(entry.category) && (
                        <span className="tag tag-muted">{categoryLabel(entry.category)}</span>
                      )}
                      {entry.status === 'draft' && <StatusTag status="draft" />}
                    </div>
                    <p className="text-sm text-muted">
                      <RequisiteText entry={entry} />
                    </p>
                  </td>
                  <td className="tabular-nums">{formatNumber(entry.units)}</td>
                  {editable && (
                    <td>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="icon-btn h-9 w-9 text-navy-900 hover:bg-sky-100"
                          disabled={position === 0 || reordering}
                          aria-label={t('Move {code} up', { code: entry.subject_code })}
                          onClick={() => onReorder(rows, position, position - 1)}
                        >
                          <ArrowUp size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn h-9 w-9 text-navy-900 hover:bg-sky-100"
                          disabled={position === rows.length - 1 || reordering}
                          aria-label={t('Move {code} down', { code: entry.subject_code })}
                          onClick={() => onReorder(rows, position, position + 1)}
                        >
                          <ArrowDown size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn h-9 w-9 text-navy-900 hover:bg-sky-100"
                          aria-expanded={open}
                          aria-label={t('Change {code}', { code: entry.subject_code })}
                          onClick={() => setOpenId(open ? null : entry.entry_id)}
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
                {open && (
                  <tr>
                    <td colSpan={4} className="border-b-2! bg-sky-50!">
                      <EntryEditor versionId={versionId} entry={entry} entries={entries} onClose={() => setOpenId(null)} />
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Rewrites the positions of a term's subjects after one moves up or down. */
async function saveOrder({ versionId, rows, from, to }) {
  const moved = [...rows];
  moved.splice(to, 0, ...moved.splice(from, 1));
  for (const [index, entry] of moved.entries()) {
    if (entry.display_order === index + 1) continue;
    await staffRequest(`/curricula/${versionId}/entries/${entry.entry_id}`, {
      method: 'PATCH',
      body: { display_order: index + 1 },
    });
  }
}

// ---------------------------------------------------------------------------
// The version itself
// ---------------------------------------------------------------------------
function DetailsForm({ version, programId, locked, onDone }) {
  const action = useStaffAction();
  const documents = useStaff('/documents', { program_id: programId, status: 'verified' });
  const [errors, setErrors] = useState({});
  const fields = [
    ...(locked ? [] : CURRICULUM_FIELDS),
    {
      name: 'document_id',
      label: msg('Official document'),
      type: 'select',
      nullable: true,
      emptyLabel: msg('None linked'),
      hint: msg('Verified documents of this program. Visitors can open it from the curriculum page when it is public.'),
    },
  ];
  const form = useRecordForm(fields, version);
  const cancel = useDiscard(form.dirty, () => onDone(null));
  useUnsavedWarning(form.dirty);

  function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(fields, missing, 'details');
      return;
    }
    if (!form.dirty) {
      onDone(null);
      return;
    }
    action.mutate(
      { path: `/curricula/${version.id}`, method: 'PATCH', body: form.changes() },
      { onSuccess: () => onDone(t('Details saved.')), onError: (error) => focusFirstError(fields, fieldErrors(error), 'details') },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="rounded-lg border border-rule bg-white p-5">
      <FormFields
        fields={fields}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        choices={{ document_id: toChoices(documents.data, (document) => document.title) }}
        disabled={action.isPending}
        idPrefix="details"
      />
      <FormError error={action.error} fields={fields} />
      <div className="mt-5 flex gap-3">
        <button type="submit" className="btn btn-royal" disabled={action.isPending}>
          {action.isPending ? t('Saving…') : t('Save details')}
        </button>
        <button type="button" className="btn btn-quiet" onClick={cancel}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

function CloneForm({ version, onDone }) {
  const navigate = useNavigate();
  const action = useStaffAction();
  const nextYear = /^(\d{4})-(\d{4})$/.exec(version.effective_school_year ?? '');
  const suggestion = nextYear ? `${Number(nextYear[1]) + 1}-${Number(nextYear[2]) + 1}` : '';
  const fields = CURRICULUM_FIELDS.slice(0, 2);
  const form = useRecordForm(fields, { version_name: '', effective_school_year: suggestion });
  const [errors, setErrors] = useState({});
  const confirm = useConfirm();

  async function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(fields, missing, 'clone');
      return;
    }
    const body = form.payload();
    const sure = await confirm({
      title: t('Create {version}?', { version: body.version_name }),
      message: t(
        'It starts as a draft with a copy of every subject in {version}. Visitors keep seeing the published curriculum until the new one is published.',
        { version: version.version_name },
      ),
      confirmLabel: t('Create the new version'),
    });
    if (!sure) return;
    action.mutate(
      { path: `/curricula/${version.id}/clone`, body },
      {
        onSuccess: ({ data }) =>
          navigate(`/staff/curricula/${data.id}`, { state: { saved: true, message: t('New version created with every subject copied into it.') } }),
        onError: (error) => focusFirstError(fields, fieldErrors(error), 'clone'),
      },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <FormFields
        fields={fields}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        disabled={action.isPending}
        idPrefix="clone"
      />
      <FormError error={action.error} fields={fields} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-royal btn-sm" disabled={action.isPending}>
          {action.isPending ? t('Copying…') : t('Create the new version')}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onDone}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

function Facts({ version }) {
  const items = [
    [t('Total units'), formatNumber(version.total_units)],
    [t('Subjects'), formatNumber(version.subject_count)],
    [t('Starts in school year'), formatSchoolYear(version.effective_school_year)],
    [t('Approval reference'), version.approval_reference],
    [t('Official document'), version.document?.title],
  ].filter(([, value]) => value);
  return (
    <dl className="flex flex-wrap gap-x-10 gap-y-3">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="label">{label}</dt>
          <dd className="font-bold text-navy-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Editor({ version, message, onReload }) {
  const navigate = useNavigate();
  const program = version.program;
  const title = `${program?.program_code ?? ''} ${version.version_name}`.trim();
  useTitle(title);
  const me = useMe().data;
  const verify = useStaffAction();
  const reorder = useStaffTask(saveOrder);
  const [editing, setEditing] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [detailsMessage, setDetailsMessage] = useState(null);

  const canEdit = canEditFor(me, program?.department_id ?? null);
  const editable = canEdit && version.editable;
  // Once a version is locked, only a content administrator can link its document.
  const canEditDetails = editable || (canEdit && me.permissions.verify_documents);
  const published = version.status === 'published';
  const entries = entriesOf(version);
  const taken = new Set(entries.map((entry) => entry.subject_id));

  return (
    <>
      <StaffHeader
        title={version.version_name}
        back={{ to: '/staff/curricula', label: t('All curricula') }}
        tags={
          <>
            <Link to={`/staff/programs/${program?.id}`} className="link font-bold">
              {program?.program_code}
            </Link>
            <StatusTag status={version.status} />
          </>
        }
        actions={
          published && (
            <a href={`/programs/${encodeURIComponent(program.program_code)}/curriculum?version=${version.id}`} target="_blank" rel="noopener" className="btn btn-quiet btn-sm">
              {t('View on the site')} <ExternalLink size={15} aria-hidden="true" />
              <span className="sr-only">{t('(opens in a new tab)')}</span>
            </a>
          )
        }
      />
      <SampleNotice
        show={version.is_sample}
        canVerify={me.permissions.review_submissions}
        busy={verify.isPending}
        error={verify.error}
        onVerify={() => verify.mutate({ path: '/sample-data/verify', body: { table: 'curriculum_versions', id: version.id } })}
      />
      {message && (
        <Notice tone="ok" className="mb-6">
          <p role="status">{message}</p>
        </Notice>
      )}
      <div className="grid gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          {editing ? (
            <DetailsForm
              version={version}
              programId={version.program_id}
              locked={!editable}
              onDone={(text) => {
                setEditing(false);
                setDetailsMessage(text);
              }}
            />
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <Facts version={version} />
              {canEditDetails && (
                <div className={`flex items-center ${detailsMessage ? 'gap-3' : ''}`}>
                  <Saved>{detailsMessage}</Saved>
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(true)}>
                    {editable ? t('Edit details') : t('Link the official document')}
                  </button>
                </div>
              )}
            </div>
          )}

          {version.warnings?.length > 0 && (
            <Notice tone="caution">
              <p className="font-bold">{t('Check before submitting')}</p>
              <ul className="mt-1 list-disc pl-5">
                {version.warnings.map((warning) => (
                  <li key={warning}>{serverText(warning)}</li>
                ))}
              </ul>
            </Notice>
          )}

          {editable && <AddSubject versionId={version.id} taken={taken} />}

          {version.years.map((year) => (
            <section key={year.year_level} aria-label={yearLabel(year.year_level)}>
              <h2 className="text-2xl">{yearLabel(year.year_level)}</h2>
              {year.terms.map((term) => (
                <div key={term.semester} className="mt-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-lg">{semesterLabel(term.semester)}</h3>
                    <p className="text-sm text-muted">{formatUnits(term.total_units)}</p>
                  </div>
                  <TermTable
                    versionId={version.id}
                    year={year}
                    term={term}
                    entries={entries}
                    editable={editable}
                    reordering={reorder.isPending}
                    onReorder={(rows, from, to) => reorder.mutate({ versionId: version.id, rows, from, to })}
                  />
                </div>
              ))}
            </section>
          ))}
          {version.years.length === 0 && (
            <p className="text-muted">
              {t('No subjects yet.')} {editable && t('Add the first one above.')}
            </p>
          )}
        </div>

        <aside className="space-y-6 xl:sticky xl:top-[calc(var(--header-height,0px)+1.5rem)] xl:self-start">
          <WorkflowPanel
            record={version}
            apiPath={`/curricula/${version.id}`}
            one={msg('curriculum version')}
            me={me}
            canEdit={canEdit}
            isLive={published}
            liveText={t('On the public site. To change it, create a new version.')}
            archivable
            dirty={editing}
            onChanged={onReload}
            onDeleted={() => navigate('/staff/curricula', { state: { saved: true, message: t('Draft deleted.') } })}
          />
          {canEdit && (published || version.status === 'archived') && (
            <section className="rounded-lg border border-rule bg-white p-5">
              <h2 className="text-xl">{t('Create a new version')}</h2>
              <p className="mt-2 text-sm">{t('Copies every subject and requisite into a draft you can edit.')}</p>
              <div className="mt-4">
                {cloning ? (
                  <CloneForm version={version} onDone={() => setCloning(false)} />
                ) : (
                  <button type="button" className="btn btn-quiet w-full" onClick={() => setCloning(true)}>
                    {t('Create a new version')}
                  </button>
                )}
              </div>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}

export default function CurriculumEditor() {
  const { id } = useParams();
  const result = useStaff(`/curricula/${id}`);
  const [view, setView] = useState({ key: 0, message: null });
  return (
    <Async result={result} label={t('Loading curriculum')} notFoundTitle={t('This curriculum version was not found')}>
      {(version) => (
        <Editor
          key={`${id}-${view.key}`}
          version={version}
          message={view.message}
          onReload={(message) => setView((current) => ({ key: current.key + 1, message }))}
        />
      )}
    </Async>
  );
}
