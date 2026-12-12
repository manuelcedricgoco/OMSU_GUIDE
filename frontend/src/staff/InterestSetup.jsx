import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { Notice } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { fieldErrors } from '../lib/api.js';
import { useDiscard } from '../lib/confirm.js';
import { useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';
import { INTEREST_CATEGORY_FIELDS, QUESTION_FIELDS } from './fields.js';
import { focusFirstError, useRecordForm } from './form.js';
import { staffRequest } from './request.js';
import { useFilters, useStaff, useStaffAction, useStaffTask } from './session.js';
import { ConfirmButton, FormError, FormFields, StaffHeader, StatusTag, Tabs } from './ui.jsx';

const VIEWS = { questions: msg('Questions'), programs: msg('Programs'), areas: msg('Interest areas') };
const STRENGTHS = [msg('Not related'), msg('1, slightly'), '2', '3', '4', msg('5, strongly')];

const weightsOf = (rows) => Object.fromEntries(rows.map((row) => [row.category_id, row.weight]));
const toRows = (weights) =>
  Object.entries(weights)
    .filter(([, weight]) => weight > 0)
    .map(([categoryId, weight]) => ({ category_id: categoryId, weight }));
const sameWeights = (a, b, categories) => categories.every((category) => (a[category.id] ?? 0) === (b[category.id] ?? 0));

/** "Technology 5, Business 2", strongest first. */
function describeWeights(rows, categories) {
  return [...rows]
    .sort((a, b) => b.weight - a.weight)
    .map((row) => {
      const category = categories.find((item) => item.id === row.category_id);
      return category ? `${category.name} ${row.weight}` : null;
    })
    .filter(Boolean)
    .join(', ');
}

/** One strength per interest area. */
function WeightFields({ legend, categories, weights, onChange, disabled }) {
  const id = useId();
  return (
    <fieldset disabled={disabled}>
      <legend className="field-label">{legend}</legend>
      <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((category) => (
          <div key={category.id}>
            <label htmlFor={`${id}-${category.id}`} className="mb-1 block text-sm">
              {category.name}
            </label>
            <select
              id={`${id}-${category.id}`}
              className="field"
              value={weights[category.id] ?? 0}
              onChange={(event) => onChange({ ...weights, [category.id]: Number(event.target.value) })}
            >
              {STRENGTHS.map((label, value) => (
                <option key={label} value={value}>
                  {t(label)}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

function FormButtons({ busy, dirty, onClose, children }) {
  const cancel = useDiscard(dirty, onClose);
  return (
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <button type="submit" className="btn btn-sm" disabled={busy}>
        {busy ? t('Saving…') : t('Save')}
      </button>
      <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={cancel}>
        {t('Cancel')}
      </button>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Questions and their answers
// ---------------------------------------------------------------------------
function QuestionForm({ question, onClose }) {
  const action = useStaffAction();
  const form = useRecordForm(QUESTION_FIELDS, question);
  const [errors, setErrors] = useState({});
  const prefix = `question-${question?.id ?? 'new'}`;

  function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(QUESTION_FIELDS, missing, prefix);
      return;
    }
    const body = question ? form.changes() : form.payload();
    // A limit on answers only fits questions that take several.
    if (body.allow_multiple === false) body.max_choices = null;
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    action.mutate(
      question
        ? { path: `/assessment/questions/${question.id}`, method: 'PATCH', body }
        : { path: '/assessment/questions', body },
      { onSuccess: onClose, onError: (error) => focusFirstError(QUESTION_FIELDS, fieldErrors(error), prefix) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="rounded-lg border border-rule bg-white p-5">
      <FormFields
        fields={QUESTION_FIELDS}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        disabled={action.isPending}
        idPrefix={prefix}
      />
      <FormError error={action.error} fields={QUESTION_FIELDS} />
      <FormButtons busy={action.isPending} dirty={form.dirty} onClose={onClose}>
        {question && (
          <div className="sm:ml-auto">
            <ConfirmButton
              question={t('Delete this question?')}
              detail={t('All its answers are deleted too. This cannot be undone.')}
              confirmLabel={t('Delete it')}
              busy={action.isPending}
              onConfirm={() => action.mutate({ path: `/assessment/questions/${question.id}`, method: 'DELETE' })}
            >
              {t('Delete question')}
            </ConfirmButton>
          </div>
        )}
      </FormButtons>
    </form>
  );
}

/** Saves an answer and the interest areas it counts toward. A new answer reports its id, so trying again does not add it twice. */
async function saveAnswer({ id, questionId, label, position, weights, weightsChanged, onAdded }) {
  let optionId = id;
  if (optionId) {
    await staffRequest(`/assessment/options/${optionId}`, { method: 'PATCH', body: { label } });
  } else {
    const { data } = await staffRequest('/assessment/options', {
      method: 'POST',
      body: { question_id: questionId, label, display_order: position },
    });
    optionId = data.id;
    onAdded(optionId);
  }
  if (weightsChanged) await staffRequest(`/assessment/options/${optionId}/weights`, { method: 'PUT', body: { weights: toRows(weights) } });
}

function AnswerForm({ questionId, option, position, categories, onClose }) {
  const id = useId();
  const task = useStaffTask(saveAnswer);
  const removal = useStaffAction();
  const before = weightsOf(option?.weights ?? []);
  const [savedId, setSavedId] = useState(option?.id ?? null);
  const [label, setLabel] = useState(option?.label ?? '');
  const [weights, setWeights] = useState(before);
  const [problem, setProblem] = useState(null);
  const busy = task.isPending || removal.isPending;
  const error = task.error ?? removal.error;

  function submit(event) {
    event.preventDefault();
    if (!label.trim()) {
      setProblem(t('Write the answer.'));
      document.getElementById(id)?.focus();
      return;
    }
    task.mutate(
      {
        id: savedId,
        questionId,
        label: label.trim(),
        position,
        weights,
        weightsChanged: !sameWeights(before, weights, categories),
        onAdded: setSavedId,
      },
      { onSuccess: onClose },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="rounded-lg border border-rule bg-white p-5">
      <label htmlFor={id} className="field-label">
        {t('Answer')}
      </label>
      <input
        id={id}
        className="field"
        maxLength={200}
        value={label}
        disabled={busy}
        aria-invalid={problem ? 'true' : undefined}
        aria-describedby={problem ? `${id}-error` : undefined}
        onChange={(event) => {
          setLabel(event.target.value);
          setProblem(null);
        }}
      />
      {problem && (
        <p id={`${id}-error`} className="field-error">
          {problem}
        </p>
      )}
      <div className="mt-5">
        <WeightFields legend={t('Choosing it shows an interest in')} categories={categories} weights={weights} onChange={setWeights} disabled={busy} />
      </div>
      <FormError error={error} />
      <FormButtons busy={busy} dirty={label !== (option?.label ?? '') || !sameWeights(before, weights, categories)} onClose={onClose}>
        {option && (
          <div className="sm:ml-auto">
            <ConfirmButton
              question={t('Delete this answer?')}
              detail={t('This cannot be undone.')}
              confirmLabel={t('Delete it')}
              busy={busy}
              onConfirm={() => removal.mutate({ path: `/assessment/options/${option.id}`, method: 'DELETE' })}
            >
              {t('Delete answer')}
            </ConfirmButton>
          </div>
        )}
      </FormButtons>
    </form>
  );
}

function Question({ question, categories, editing, onEdit }) {
  const close = () => onEdit(null);
  const lastPosition = Math.max(0, ...question.options.map((option) => option.display_order ?? 0));
  return (
    <li className="py-6">
      {editing === question.id ? (
        <QuestionForm question={question} onClose={close} />
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h2 className="text-xl">{question.prompt}</h2>
            <p className="mt-1 text-sm text-muted">
              {question.allow_multiple
                ? question.max_choices
                  ? t('Up to {count} answers', { count: question.max_choices })
                  : t('Several answers')
                : t('One answer')}
              {question.help_text ? `. ${question.help_text}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {!question.is_active && <StatusTag status="hidden" />}
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => onEdit(question.id)}>
              {t('Edit question')}
            </button>
          </div>
        </div>
      )}
      <ul className="mt-4 space-y-2">
        {question.options.map((option) => {
          const areas = describeWeights(option.weights, categories);
          return (
            <li key={option.id}>
              {editing === option.id ? (
                <AnswerForm questionId={question.id} option={option} categories={categories} onClose={close} />
              ) : (
                <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-lg border border-rule bg-white px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-bold text-navy-900">{option.label}</p>
                    <p className={`text-sm ${areas ? 'text-muted' : 'font-bold text-caution'}`}>
                      {areas || t('Does not count toward any interest area yet')}
                    </p>
                  </div>
                  <button type="button" className="link cursor-pointer text-sm" onClick={() => onEdit(option.id)}>
                    {t('Edit')} <span className="sr-only">{option.label}</span>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-3">
        {editing === `add-${question.id}` ? (
          <AnswerForm questionId={question.id} option={null} position={lastPosition + 1} categories={categories} onClose={close} />
        ) : (
          <button type="button" className="link cursor-pointer text-sm" onClick={() => onEdit(`add-${question.id}`)}>
            {t('Add an answer')} <span className="sr-only">{t('to: {question}', { question: question.prompt })}</span>
          </button>
        )}
      </div>
    </li>
  );
}

function Questions({ data }) {
  // Which question or answer is open for editing: its id, "add-<question id>", "new", or null.
  const [editing, setEditing] = useState(null);
  return (
    <>
      {editing === 'new' ? (
        <QuestionForm question={null} onClose={() => setEditing(null)} />
      ) : (
        <button type="button" className="btn btn-royal" onClick={() => setEditing('new')}>
          <Plus size={18} aria-hidden="true" /> {t('Add a question')}
        </button>
      )}
      {data.questions.length === 0 ? (
        <p className="mt-6 text-muted">{t('The interest check has no questions yet, so visitors cannot take it.')}</p>
      ) : (
        <ol className="mt-6 divide-y divide-rule border-y border-rule">
          {data.questions.map((question) => (
            <Question key={question.id} question={question} categories={data.categories} editing={editing} onEdit={setEditing} />
          ))}
        </ol>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------
function ProgramForm({ program, categories, onClose }) {
  const action = useStaffAction();
  const before = weightsOf(program.categories);
  const [weights, setWeights] = useState(before);

  function submit(event) {
    event.preventDefault();
    if (sameWeights(before, weights, categories)) {
      onClose();
      return;
    }
    action.mutate(
      { path: `/assessment/programs/${program.id}/categories`, method: 'PUT', body: { categories: toRows(weights) } },
      { onSuccess: onClose },
    );
  }

  return (
    <form onSubmit={submit} className="mt-4 rounded-lg border border-rule bg-white p-5">
      <WeightFields
        legend={t('How closely {program} relates to each interest area', { program: program.program_code })}
        categories={categories}
        weights={weights}
        onChange={setWeights}
        disabled={action.isPending}
      />
      <FormError error={action.error} />
      <FormButtons busy={action.isPending} dirty={!sameWeights(before, weights, categories)} onClose={onClose} />
    </form>
  );
}

function Programs({ data }) {
  const [editing, setEditing] = useState(null);
  return (
    <>
      <p className="max-w-prose text-muted">
        {t('A program is suggested to visitors whose answers point to the same interest areas. Programs without any are never suggested.')}
      </p>
      <ul className="mt-5 divide-y divide-rule border-y border-rule">
        {data.programs.map((program) => {
          const areas = describeWeights(program.categories, data.categories);
          return (
            <li key={program.id} className="py-4">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="min-w-0">
                  <h2 className="text-lg">
                    {program.program_code}, {program.program_name}
                  </h2>
                  <p className={`mt-0.5 text-sm ${areas ? 'text-muted' : 'font-bold text-caution'}`}>
                    {areas || t('Not related to any interest area yet')}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  {program.status !== 'active' && <StatusTag status={program.status} />}
                  {editing !== program.id && (
                    <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(program.id)}>
                      {t('Edit')} <span className="sr-only">{program.program_code}</span>
                    </button>
                  )}
                </div>
              </div>
              {editing === program.id && <ProgramForm program={program} categories={data.categories} onClose={() => setEditing(null)} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

// ---------------------------------------------------------------------------
// Interest areas
// ---------------------------------------------------------------------------
function AreaForm({ area, onClose }) {
  const action = useStaffAction();
  const form = useRecordForm(INTEREST_CATEGORY_FIELDS, area);
  const [errors, setErrors] = useState({});
  const prefix = `area-${area?.id ?? 'new'}`;

  function submit(event) {
    event.preventDefault();
    const missing = form.missing();
    setErrors(missing);
    if (Object.keys(missing).length > 0) {
      focusFirstError(INTEREST_CATEGORY_FIELDS, missing, prefix);
      return;
    }
    const body = area ? form.changes() : form.payload();
    if (Object.keys(body).length === 0) {
      onClose();
      return;
    }
    action.mutate(
      area
        ? { path: `/assessment/categories/${area.id}`, method: 'PATCH', body }
        : { path: '/assessment/categories', body },
      { onSuccess: onClose, onError: (error) => focusFirstError(INTEREST_CATEGORY_FIELDS, fieldErrors(error), prefix) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="rounded-lg border border-rule bg-white p-5">
      <FormFields
        fields={INTEREST_CATEGORY_FIELDS}
        form={form}
        errors={{ ...fieldErrors(action.error), ...errors }}
        disabled={action.isPending}
        idPrefix={prefix}
      />
      <FormError error={action.error} fields={INTEREST_CATEGORY_FIELDS} />
      <FormButtons busy={action.isPending} dirty={form.dirty} onClose={onClose}>
        {area && (
          <div className="sm:ml-auto">
            <ConfirmButton
              question={t('Delete {title}?', { title: area.name })}
              detail={t('Answers and programs stop counting toward it. This cannot be undone.')}
              confirmLabel={t('Delete it')}
              busy={action.isPending}
              onConfirm={() => action.mutate({ path: `/assessment/categories/${area.id}`, method: 'DELETE' })}
            >
              {t('Delete area')}
            </ConfirmButton>
          </div>
        )}
      </FormButtons>
    </form>
  );
}

function Areas({ data }) {
  const [editing, setEditing] = useState(null);
  return (
    <>
      {editing === 'new' ? (
        <AreaForm area={null} onClose={() => setEditing(null)} />
      ) : (
        <button type="button" className="btn btn-royal" onClick={() => setEditing('new')}>
          <Plus size={18} aria-hidden="true" /> {t('Add an interest area')}
        </button>
      )}
      <ul className="mt-6 divide-y divide-rule border-y border-rule">
        {data.categories.map((area) => (
          <li key={area.id} className="py-4">
            {editing === area.id ? (
              <AreaForm area={area} onClose={() => setEditing(null)} />
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
                <div className="min-w-0">
                  <h2 className="text-lg">{area.name}</h2>
                  {area.description && <p className="mt-0.5 text-sm text-muted">{area.description}</p>}
                </div>
                <div className="flex items-center gap-3">
                  {!area.is_active && <StatusTag status="inactive" />}
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => setEditing(area.id)}>
                    {t('Edit')} <span className="sr-only">{area.name}</span>
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function InterestSetup() {
  useTitle(t('Interest check'));
  const [filter] = useFilters();
  const view = Object.hasOwn(VIEWS, filter('show')) ? filter('show') : 'questions';
  const result = useStaff('/assessment');
  return (
    <>
      <StaffHeader
        title={t('Interest check')}
        intro={t('Each answer counts toward interest areas. Visitors see the programs whose areas match theirs best. Their answers are never stored.')}
      />
      <Notice tone="caution" className="mb-6">
        <p>{t('Keep questions about interests. Do not ask for names, grades, health, religion or other personal details.')}</p>
      </Notice>
      <Tabs
        label={t('Parts of the interest check')}
        items={Object.entries(VIEWS).map(([key, label]) => ({ label: t(label), to: `?show=${key}`, current: key === view }))}
      />
      <Async result={result} label={t('Loading the interest check')}>
        {(data) => {
          if (view === 'programs') return <Programs data={data} />;
          if (view === 'areas') return <Areas data={data} />;
          return <Questions data={data} />;
        }}
      </Async>
    </>
  );
}
