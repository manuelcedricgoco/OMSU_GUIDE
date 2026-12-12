import { Plus } from 'lucide-react';
import { Fragment, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Notice } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useConfirm } from '../lib/confirm.js';
import { CATEGORY_LABELS, categoryLabel, semesterLabel, termLabel, yearLabel } from '../lib/format.js';
import { useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { FilePreview, OpenFile, StartReading } from './DocumentParts.jsx';
import { useUnsavedWarning } from './form.js';
import { byAndOn } from './labels.js';
import {
  blankRow,
  failureText,
  groupByTerm,
  parseCodes,
  requisitesText,
  rowProblems,
  subjectMatch,
  toNumber,
  unitsText,
  withKeys,
  withoutKeys,
} from './reading.js';
import { useStaff, useStaffAction } from './session.js';
import { ConfirmButton, FormError, Saved, StaffHeader } from './ui.jsx';

const YEARS = [1, 2, 3, 4, 5, 6];
const SEMESTERS = ['first', 'second', 'summer'];
const VERSION_FIELDS = [{ name: 'version_name' }, { name: 'effective_school_year' }];

const ask = (reading) => (reading?.status === 'reading' ? 3000 : false);

export default function Reading() {
  const { id } = useParams();
  useTitle(t('Check the subjects AI read'));
  // While AI is still reading, the page asks for the result every few seconds.
  const result = useStaff(`/readings/${id}`, undefined, { refetchInterval: (query) => ask(query.state.data?.data) });
  return (
    <Async result={result} label={t('Loading the AI reading')}>
      {(reading) => <ReadingPage key={`${reading.id}-${reading.status}`} reading={reading} />}
    </Async>
  );
}

function ReadingPage({ reading }) {
  const program = reading.program;
  return (
    <>
      <StaffHeader
        title={t('Check the subjects AI read')}
        back={{ to: '/staff/documents', label: t('Documents') }}
        intro={t('Read from {file} for {program}.', {
          file: reading.document?.title ?? '',
          program: program ? `${program.program_code}, ${program.program_name}` : '',
        })}
        actions={reading.document && <OpenFile document={reading.document}>{t('Open the file in a new tab')}</OpenFile>}
      />
      {reading.status === 'reading' && (
        <Notice className="mb-6">
          <p role="status" className="font-bold">
            {t('Gemini is reading the file.')}
          </p>
          <p>{t('This usually takes less than two minutes. You can leave this page; the result is kept with the document.')}</p>
        </Notice>
      )}
      {reading.status === 'failed' && <Failed reading={reading} />}
      {reading.status === 'applied' && <Applied reading={reading} />}
      {reading.status === 'ready' && <Checking reading={reading} />}
    </>
  );
}

function DeleteReading({ reading, detail }) {
  const action = useStaffAction();
  const navigate = useNavigate();
  return (
    <>
      <ConfirmButton
        question={t('Delete this AI reading?')}
        detail={detail}
        confirmLabel={t('Delete it')}
        busy={action.isPending}
        onConfirm={() =>
          action.mutate(
            { path: `/readings/${reading.id}`, method: 'DELETE' },
            { onSuccess: () => navigate('/staff/documents', { state: { saved: true, message: t('AI reading deleted.') } }) },
          )
        }
      >
        {t('Delete this reading')}
      </ConfirmButton>
      {action.error && (
        <p role="alert" className="field-error">
          {action.error.message}
        </p>
      )}
    </>
  );
}

function Failed({ reading }) {
  return (
    <>
      <Notice tone="danger" className="mb-6">
        <p role="alert">{failureText(reading.error)}</p>
        {reading.notes && <p className="mt-2 whitespace-pre-line">{reading.notes}</p>}
      </Notice>
      <div className="flex flex-wrap items-start gap-3">
        {reading.document && <StartReading document={reading.document} label={t('Try again')} />}
        <DeleteReading reading={reading} detail={t('The file stays. You can ask AI to read it again later.')} />
      </div>
    </>
  );
}

function Applied({ reading }) {
  return (
    <Notice tone="ok" className="mb-6">
      <p>
        {t('A draft curriculum was made from this reading.')} {byAndOn(t('Made'), reading.applied_by_name, reading.applied_at)}.
      </p>
      {reading.version && (
        <p className="mt-2">
          <Link to={`/staff/curricula/${reading.version.id}`} className="link font-bold">
            {t('Open {name}', { name: reading.version.version_name })}
          </Link>
        </p>
      )}
    </Notice>
  );
}

// ---------------------------------------------------------------------------
// Checking the rows
// ---------------------------------------------------------------------------
function MatchNote({ match, onUseTitle }) {
  if (match.kind === 'existing') return <span className="tag tag-ok">{t('In the subject list')}</span>;
  return (
    <>
      <span className="tag tag-muted">{t('New subject')}</span>
      {match.sameCode.map((subject) => (
        <p key={subject.id} className="mt-1 text-sm">
          {t('The subject list already has {code} titled {title}.', { code: subject.subject_code, title: subject.subject_name })}{' '}
          <button type="button" className="link cursor-pointer font-bold" onClick={() => onUseTitle(subject.subject_name)}>
            {t('Use that title')}
          </button>
        </p>
      ))}
    </>
  );
}

function Field({ id, label, hint, className = '', children }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="field-hint">
          {hint}
        </p>
      )}
    </div>
  );
}

const asText = (value) => (value === null || value === undefined ? '' : String(value));

/** The form that opens under a row to fix what AI misread. */
function RowEditor({ row, onDone, onCancel }) {
  const [draft, setDraft] = useState(() => ({
    ...row,
    units: asText(row.units),
    lecture_units: asText(row.lecture_units),
    laboratory_units: asText(row.laboratory_units),
    prerequisites: row.prerequisites.join(', '),
    corequisites: row.corequisites.join(', '),
  }));
  const id = (name) => `${row.key}-${name}`;
  const bind = (name) => ({
    id: id(name),
    className: 'field',
    value: draft[name],
    onChange: (event) => setDraft((current) => ({ ...current, [name]: event.target.value })),
  });

  function done(event) {
    event.preventDefault();
    const next = {
      ...row,
      subject_code: draft.subject_code.replace(/\s+/g, ' ').trim(),
      subject_name: draft.subject_name.replace(/\s+/g, ' ').trim(),
      units: toNumber(draft.units),
      lecture_units: toNumber(draft.lecture_units),
      laboratory_units: toNumber(draft.laboratory_units),
      year_level: Number(draft.year_level),
      semester: draft.semester,
      category: draft.category,
      prerequisites: parseCodes(draft.prerequisites),
      corequisites: parseCodes(draft.corequisites),
      note: draft.note.trim(),
    };
    // A changed row has to be compared with the file again.
    const changed = JSON.stringify({ ...next, checked: null }) !== JSON.stringify({ ...row, checked: null });
    onDone(changed ? { ...next, checked: false } : next);
  }

  const number = { type: 'number', inputMode: 'decimal', min: 0, max: 30, step: 0.5 };
  return (
    <form noValidate onSubmit={done} className="rounded-lg border border-rule bg-white p-4 sm:p-5">
      <div className="grid gap-4 sm:grid-cols-6">
        <Field id={id('subject_code')} label={t('Code')} className="sm:col-span-2">
          <input {...bind('subject_code')} maxLength={30} autoComplete="off" />
        </Field>
        <Field id={id('subject_name')} label={t('Title')} className="sm:col-span-4">
          <input {...bind('subject_name')} maxLength={200} autoComplete="off" />
        </Field>
        <Field id={id('units')} label={t('Units')} className="sm:col-span-2">
          <input {...bind('units')} {...number} />
        </Field>
        <Field id={id('lecture_units')} label={t('Lecture units')} className="sm:col-span-2">
          <input {...bind('lecture_units')} {...number} />
        </Field>
        <Field id={id('laboratory_units')} label={t('Laboratory units')} className="sm:col-span-2">
          <input {...bind('laboratory_units')} {...number} />
        </Field>
        <Field id={id('year_level')} label={t('Year')} className="sm:col-span-2">
          <select {...bind('year_level')}>
            {YEARS.map((year) => (
              <option key={year} value={year}>
                {yearLabel(year)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={id('semester')} label={t('Term')} className="sm:col-span-2">
          <select {...bind('semester')}>
            {SEMESTERS.map((semester) => (
              <option key={semester} value={semester}>
                {semesterLabel(semester)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={id('category')} label={t('Category')} className="sm:col-span-2">
          <select {...bind('category')}>
            {Object.keys(CATEGORY_LABELS).map((category) => (
              <option key={category} value={category}>
                {categoryLabel(category)}
              </option>
            ))}
          </select>
        </Field>
        <Field id={id('prerequisites')} label={t('Prerequisites')} hint={t('Subject codes, separated by commas.')} className="sm:col-span-3">
          <input {...bind('prerequisites')} aria-describedby={`${id('prerequisites')}-hint`} autoComplete="off" />
        </Field>
        <Field id={id('corequisites')} label={t('Corequisites')} hint={t('Subject codes, separated by commas.')} className="sm:col-span-3">
          <input {...bind('corequisites')} aria-describedby={`${id('corequisites')}-hint`} autoComplete="off" />
        </Field>
        <Field id={id('note')} label={t('Note')} hint={t('For example, a requirement such as 3rd year standing.')} className="sm:col-span-6">
          <input {...bind('note')} maxLength={500} aria-describedby={`${id('note')}-hint`} autoComplete="off" />
        </Field>
      </div>
      <div className="form-actions">
        <button type="submit" className="btn btn-royal btn-sm">
          {t('Done')}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}>
          {t('Cancel')}
        </button>
      </div>
    </form>
  );
}

function ReadRow({ row, problems, match, editing, onChange, onEdit, onRemove }) {
  const name = row.subject_code || t('New subject');
  return (
    <tr className={editing ? 'row-open' : undefined}>
      <td className="align-top">
        <input
          type="checkbox"
          className="check mt-1"
          checked={row.checked}
          aria-label={t('{code} matches the file', { code: name })}
          onChange={(event) => onChange({ ...row, checked: event.target.checked })}
        />
      </td>
      <td className="align-top">
        {/* The buttons sit beside the subject on wider screens and under it on phones. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <p>
              <span className="font-extrabold">{row.subject_code || '—'}</span> {row.subject_name}
            </p>
            <p className="text-sm text-muted">
              {categoryLabel(row.category)}. {unitsText(row)}.{row.note ? ` ${row.note}` : ''}
            </p>
            {requisitesText(row) && <p className="text-sm">{requisitesText(row)}</p>}
            <div className="mt-1">
              <MatchNote match={match} onUseTitle={(title) => onChange({ ...row, subject_name: title, checked: false })} />
            </div>
            {problems?.map((problem) => (
              <p key={problem} className="field-error">
                {problem}
              </p>
            ))}
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className="btn btn-quiet btn-sm" aria-expanded={editing} onClick={onEdit}>
              {editing ? t('Close') : t('Edit')} <span className="sr-only">{name}</span>
            </button>
            <ConfirmButton
              question={t('Remove {code} from the list?', { code: name })}
              detail={t('It is not added to the curriculum. You can add it again by hand.')}
              confirmLabel={t('Remove it')}
              onConfirm={onRemove}
            >
              {t('Remove')} <span className="sr-only">{name}</span>
            </ConfirmButton>
          </div>
        </div>
      </td>
    </tr>
  );
}

function Checking({ reading }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const save = useStaffAction();
  const apply = useStaffAction();
  const [rows, setRows] = useState(() => withKeys(reading.rows));
  const [savedRows, setSavedRows] = useState(rows);
  const [editing, setEditing] = useState(null);
  const [names, setNames] = useState({ version_name: '', effective_school_year: '' });
  const [nameErrors, setNameErrors] = useState({});
  const dirty = rows !== savedRows;
  useUnsavedWarning(dirty);

  const known = reading.known_subjects ?? [];
  const problems = useMemo(() => rowProblems(rows), [rows]);
  const groups = useMemo(() => groupByTerm(rows), [rows]);
  const left = rows.filter((row) => !row.checked).length;
  const reused = rows.filter((row) => subjectMatch(row, known).kind === 'existing').length;
  const ready = rows.length > 0 && left === 0 && problems.size === 0;

  const change = (next) => setRows((current) => current.map((row) => (row.key === next.key ? next : row)));
  const remove = (key) => {
    setRows((current) => current.filter((row) => row.key !== key));
    setEditing(null);
  };
  function add() {
    const last = rows.at(-1);
    const [row] = withKeys([blankRow(last?.year_level, last?.semester)]);
    setRows((current) => [...current, row]);
    setEditing(row.key);
  }
  function cancelEdit(row) {
    // A row added by hand and left empty goes away again.
    if (!row.subject_code && !row.subject_name) remove(row.key);
    else setEditing(null);
  }

  function saveForLater() {
    const sent = rows;
    save.mutate({ path: `/readings/${reading.id}`, method: 'PATCH', body: { rows: withoutKeys(sent) } }, { onSuccess: () => setSavedRows(sent) });
  }

  async function makeCurriculum(event) {
    event.preventDefault();
    const missing = {};
    if (names.version_name.trim().length < 3) missing.version_name = t('Give the version a name of at least 3 characters.');
    if (!/^\d{4}-\d{4}$/.test(names.effective_school_year.trim())) {
      missing.effective_school_year = t('Enter the school year as two consecutive years, for example 2026-2027.');
    }
    setNameErrors(missing);
    if (Object.keys(missing).length > 0) {
      document.getElementById(`make-${Object.keys(missing)[0]}`)?.focus();
      return;
    }
    const sure = await confirm({
      title: t('Make a draft curriculum for {program}?', { program: reading.program?.program_code ?? '' }),
      message: (
        <>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t('Subjects in the curriculum: {count}', { count: rows.length })}</li>
            <li>{t('Taken from the subject list: {count}', { count: reused })}</li>
            <li>{t('Added to the subject list as drafts: {count}', { count: rows.length - reused })}</li>
          </ul>
          <p>{t('Nothing is published. The draft goes through the usual review before visitors see it.')}</p>
        </>
      ),
      confirmLabel: t('Make the draft'),
      tone: 'plain',
    });
    if (!sure) return;
    apply.mutate(
      {
        path: `/readings/${reading.id}/apply`,
        body: { rows: withoutKeys(rows), version_name: names.version_name.trim(), effective_school_year: names.effective_school_year.trim() },
      },
      {
        onSuccess: ({ data }) =>
          navigate(`/staff/curricula/${data.id}`, {
            state: { saved: true, message: t('Draft curriculum made from the AI reading. Check it, then submit it for review.') },
          }),
      },
    );
  }

  const errors = { ...fieldErrors(apply.error), ...nameErrors };
  const field = (name) => ({
    id: `make-${name}`,
    className: 'field',
    value: names[name],
    'aria-invalid': errors[name] ? 'true' : undefined,
    'aria-describedby': errors[name] ? `make-${name}-error` : undefined,
    onChange: (event) => {
      setNames((current) => ({ ...current, [name]: event.target.value }));
      setNameErrors((current) => ({ ...current, [name]: undefined }));
    },
  });

  return (
    <>
      <Notice className="mb-6">
        <p>
          {t(
            'AI can misread codes, units and terms. Compare each subject with the file, fix what is wrong, then tick it. Subjects already in the subject list are reused; the others are added as new draft subjects.',
          )}
        </p>
      </Notice>
      {reading.notes && (
        <Notice tone="caution" className="mb-6">
          <p className="font-bold">{t('AI said these parts were hard to read:')}</p>
          <p className="whitespace-pre-line">{reading.notes}</p>
        </Notice>
      )}
      {reading.document && <FilePreview document={reading.document} />}

      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <p className="font-bold">{t('Checked: {done} of {total}', { done: rows.length - left, total: rows.length })}</p>
        <button type="button" className="btn btn-quiet btn-sm" disabled={!dirty || save.isPending} onClick={saveForLater}>
          {save.isPending ? t('Saving…') : t('Save for later')}
        </button>
        <Saved>{save.isSuccess && !dirty ? t('Saved.') : null}</Saved>
        <DeleteReading reading={reading} detail={t('What you checked so far is lost. The file stays, and AI can read it again.')} />
      </div>
      {save.error && (
        <Notice tone="danger" className="mb-6">
          <p role="alert">{save.error.message}</p>
        </Notice>
      )}

      {groups.map((group) => (
        <section key={group.id} className="mb-8" aria-labelledby={`term-${group.id}`}>
          <h2 id={`term-${group.id}`} className="mb-3 text-xl">
            {termLabel(group.year, group.semester)}
          </h2>
          <div>
            {/* The same column widths in every term, so the terms line up. */}
            <table className="data-table w-full table-fixed">
              <caption className="sr-only">{t('Subjects AI read for {term}', { term: termLabel(group.year, group.semester) })}</caption>
              <colgroup>
                <col className="w-16 sm:w-20" />
                <col />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t('Checked')}</th>
                  <th scope="col">{t('Subject')}</th>
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row) => (
                  <Fragment key={row.key}>
                    <ReadRow
                      row={row}
                      problems={problems.get(row.key)}
                      match={subjectMatch(row, known)}
                      editing={editing === row.key}
                      onChange={change}
                      onEdit={() => (editing === row.key ? cancelEdit(row) : setEditing(row.key))}
                      onRemove={() => remove(row.key)}
                    />
                    {editing === row.key && (
                      <tr>
                        <td colSpan={2} className="panel-cell">
                          <RowEditor
                            row={row}
                            onDone={(next) => {
                              change(next);
                              setEditing(null);
                            }}
                            onCancel={() => cancelEdit(row)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {rows.length === 0 && <p className="mb-6 text-muted">{t('No subjects are left in the list.')}</p>}
      <button type="button" className="btn btn-quiet" onClick={add}>
        <Plus size={18} aria-hidden="true" /> {t('Add a subject AI missed')}
      </button>

      <section aria-labelledby="make-heading" className="mt-10 max-w-3xl border-t border-rule pt-6">
        <h2 id="make-heading" className="text-2xl">
          {t('Make the draft curriculum')}
        </h2>
        <p className="mt-2 text-muted">
          {left > 0
            ? t('Tick every subject first. Subjects left to check: {count}.', { count: left })
            : problems.size > 0
              ? t('Fix the problems marked in red first.')
              : t('Every subject is checked. Name the new version to make it.')}
        </p>
        <form noValidate onSubmit={makeCurriculum} className="mt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="make-version_name" className="field-label">
                {t('Version name')}
              </label>
              <input {...field('version_name')} maxLength={120} placeholder={t('For example, 2026 revised curriculum')} />
              {errors.version_name && (
                <p id="make-version_name-error" className="field-error">
                  {errors.version_name}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="make-effective_school_year" className="field-label">
                {t('Effective school year')}
              </label>
              <input {...field('effective_school_year')} maxLength={9} inputMode="numeric" placeholder="2026-2027" />
              {errors.effective_school_year && (
                <p id="make-effective_school_year-error" className="field-error">
                  {errors.effective_school_year}
                </p>
              )}
            </div>
          </div>
          <FormError error={apply.error} fields={VERSION_FIELDS} />
          <div className="form-actions">
            <button type="submit" className="btn btn-royal" disabled={!ready || apply.isPending}>
              {apply.isPending ? t('Making the draft…') : t('Make the draft curriculum')}
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
