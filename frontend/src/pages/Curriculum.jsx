import { MessageCircleQuestion, Printer, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Breadcrumbs, DocumentLink, Fact, Notice, ReportLink, SampleTag, SavedCopy } from '../components/Bits.jsx';
import { PrintDisclaimer, PrintHeader } from '../components/Print.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { useAskPanel } from '../lib/assistant.js';
import { termsFromYears } from '../lib/terms.js';
import {
  SEMESTER_ORDER,
  categoryLabel,
  categoryTag,
  formatNumber,
  formatSchoolYear,
  formatUnits,
  plural,
  semesterLabel,
  termKey,
  termLabel,
  yearLabel,
} from '../lib/format.js';
import { useApi, useScrollToHash, useSite, useTitle } from '../lib/hooks.js';
import { rich, t } from '../lib/i18n.js';

function indexCurriculum(data) {
  const entries = new Map();
  const bySubject = new Map();
  for (const year of data?.years ?? []) {
    for (const term of year.terms) {
      for (const subject of term.subjects) {
        const entry = { subject, year: year.year_level, semester: term.semester };
        entries.set(subject.entry_id, entry);
        bySubject.set(subject.subject_id, entry);
      }
    }
  }
  return { entries, bySubject };
}

function unitsByCategory(years) {
  const totals = new Map();
  for (const year of years) {
    for (const term of year.terms) {
      for (const subject of term.subjects) {
        const key = subject.category ?? 'other';
        const total = totals.get(key) ?? { units: 0, subjects: 0 };
        totals.set(key, { units: total.units + (Number(subject.units) || 0), subjects: total.subjects + 1 });
      }
    }
  }
  return [...totals.entries()]
    .map(([category, total]) => ({ category, units: Math.round(total.units * 100) / 100, subjects: total.subjects }))
    .sort((a, b) => b.units - a.units);
}

const prefersReducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isWideScreen = () => window.matchMedia?.('(min-width: 1024px)').matches ?? true;

/**
 * Scrolls a subject row into view when it is off screen. On small screens the
 * subject details sheet covers the lower half, so rows there count as hidden too.
 */
function revealRow(entryId, { focus = false } = {}) {
  const row = document.getElementById(`entry-${entryId}`);
  if (!row) return;
  const wide = isWideScreen();
  const visibleBottom = window.innerHeight * (wide ? 1 : 0.5);
  const { top, bottom } = row.getBoundingClientRect();
  if (top < 0 || bottom > visibleBottom) {
    row.scrollIntoView({ block: wide ? 'center' : 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }
  if (focus) row.querySelector('button')?.focus({ preventScroll: true });
}

/** Orders requisites as they are taken: by term, then by code. */
function inStudyOrder(items, index) {
  const rank = (item) => {
    const target = index.bySubject.get(item.subject_id);
    return target ? target.year * 10 + (SEMESTER_ORDER[target.semester] ?? 9) : Number.MAX_SAFE_INTEGER;
  };
  return [...items].sort((a, b) => rank(a) - rank(b) || a.subject_code.localeCompare(b.subject_code));
}

export default function Curriculum() {
  const { code } = useParams();
  const [params, setParams] = useSearchParams();
  const versionId = params.get('version') || undefined;
  const result = useApi(`/programs/${encodeURIComponent(code)}/curriculum`, versionId ? { version: versionId } : undefined, {
    keepPrevious: true,
  });
  const [selectedId, setSelectedId] = useState(null);
  const [showPlain, setShowPlain] = useState(false);
  const openQuestions = useAskPanel();
  const site = useSite();
  const data = result.data;
  const index = useMemo(() => indexCurriculum(data), [data]);
  useTitle(data ? t('{program} curriculum', { program: data.program.program_code }) : t('Curriculum'));
  useScrollToHash(Boolean(data));

  if (result.isPending) {
    return (
      <div className="page">
        <Loading label={t('Loading curriculum')} />
      </div>
    );
  }
  if (result.isError) {
    if (result.error.status === 404) {
      return (
        <div className="page">
          <Breadcrumbs
            items={[{ to: '/programs', label: t('Programs') }, { to: `/programs/${code}`, label: code }, { label: t('Curriculum') }]}
          />
          <EmptyState
            title={t('No published curriculum yet')}
            action={
              <Link to={`/programs/${code}`} className="btn btn-quiet">
                {t('Back to the program')}
              </Link>
            }
          >
            {t('The curriculum for this program has not been published on OMSU-GUIDE yet, or the version you asked for is not available. Ask the department for the current list of subjects.')}
          </EmptyState>
        </div>
      );
    }
    return (
      <div className="page">
        <ErrorState error={result.error} onRetry={result.refetch} />
      </div>
    );
  }

  const { program, version, versions } = data;
  const current = versions.find((item) => item.status === 'published');
  const archived = version.status === 'archived';
  const selected = selectedId ? index.entries.get(selectedId) : undefined;
  const needs = new Set(
    selected ? [...selected.subject.prerequisites, ...selected.subject.corequisites].map((item) => item.subject_id) : [],
  );
  const leads = new Set(selected ? selected.subject.required_for.map((item) => item.subject_id) : []);
  const search = versionId ? `?version=${versionId}` : '';

  function rowClass(subject) {
    if (subject.entry_id === selectedId) return 'row-selected';
    if (needs.has(subject.subject_id)) return 'row-needs';
    if (leads.has(subject.subject_id)) return 'row-leads';
    return undefined;
  }

  function select(entryId, { focus = false } = {}) {
    setSelectedId(entryId);
    if (entryId) revealRow(entryId, { focus });
  }

  function changeVersion(id) {
    setSelectedId(null);
    setParams(id === current?.id ? {} : { version: id });
  }

  const panel = selected && (
    <SubjectPanel
      entry={selected}
      index={index}
      onSelect={(id) => select(id, { focus: true })}
      onClose={() => setSelectedId(null)}
    />
  );

  return (
    <div
      className="page pb-10"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && selectedId) setSelectedId(null);
      }}
    >
      <Breadcrumbs
        items={[
          { to: '/programs', label: t('Programs') },
          { to: `/programs/${program.program_code}`, label: program.program_code },
          { label: t('Curriculum') },
        ]}
      />
      <SavedCopy at={result.savedAt} className="mt-4" />
      <PrintHeader site={site.data} className="hidden print:block" />

      <header className="mt-6 flex flex-wrap items-end justify-between gap-6">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-royal-600">
            {t('{program} curriculum', { program: program.program_code })}
            <SampleTag show={version.is_sample} />
            {archived && <span className="tag tag-muted">{t('Archived')}</span>}
          </p>
          <h1 className="page-title mt-1">{version.version_name}</h1>
          <p className="mt-2 text-lg">
            <Link className="link" to={`/programs/${program.program_code}`}>
              {program.program_name}
            </Link>
          </p>
        </div>
        <div className="no-print flex flex-wrap items-end gap-3">
          {versions.length > 1 && (
            <div>
              <label htmlFor="curriculum-version" className="field-label text-sm">
                {t('Curriculum version')}
              </label>
              <select
                id="curriculum-version"
                className="field"
                value={version.id}
                onChange={(event) => changeVersion(event.target.value)}
              >
                {versions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.version_name} ({item.status === 'published' ? t('current') : t('archived')})
                  </option>
                ))}
              </select>
            </div>
          )}
          {!archived && (
            <button type="button" className="btn btn-quiet" aria-haspopup="dialog" onClick={openQuestions}>
              <MessageCircleQuestion size={18} aria-hidden="true" /> {t('Ask about it')}
            </button>
          )}
          <button type="button" className="btn btn-quiet" onClick={() => window.print()}>
            <Printer size={18} aria-hidden="true" /> {t('Print')}
          </button>
        </div>
      </header>

      {archived && (
        <Notice tone="caution" className="mt-6">
          {current
            ? rich(
                'This curriculum version has been archived and replaced by <a>{version}</a>. Check with the department which version applies to you.',
                {
                  a: (text) => (
                    <button type="button" className="font-bold underline" onClick={() => changeVersion(current.id)}>
                      {text}
                    </button>
                  ),
                },
                { version: current.version_name },
              )
            : t('This curriculum version has been archived. Check with the department which version applies to you.')}
        </Notice>
      )}
      {version.notes && (
        <Notice className="mt-4">
          <p>{version.notes}</p>
        </Notice>
      )}

      <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 border-y border-rule py-5">
        <Fact label={t('Total units')}>{formatNumber(data.total_units)}</Fact>
        <Fact label={t('Subjects')}>{formatNumber(data.subject_count)}</Fact>
        <Fact label={t('Years')}>{formatNumber(data.years.length)}</Fact>
        <Fact label={t('Effective school year')}>{formatSchoolYear(version.effective_school_year)}</Fact>
        {version.approval_reference && <Fact label={t('Approved under')}>{version.approval_reference}</Fact>}
      </dl>
      {data.document && (
        <div className="mt-6">
          <DocumentLink document={data.document} />
        </div>
      )}

      <section aria-label={t('Terms at a glance')} className="no-print mt-8">
        <TermStrip
          terms={termsFromYears(data.years)}
          size="lg"
          showYears
          label={t('Jump to a term')}
          activeKey={selected ? termKey(selected.year, selected.semester) : undefined}
          termHref={(term) => ({ search, hash: `#${termKey(term.year_level, term.semester)}` })}
        />
      </section>

      <div
        className={`mt-10 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-10 ${result.isPlaceholderData ? 'opacity-60' : ''}`}
      >
        <div className="min-w-0">
          <div className="no-print flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-rule pb-4">
            <p className="text-sm text-muted">{t('Select a subject to see what to take before it and what it opens the way to.')}</p>
            <label className="inline-flex items-center gap-2 text-sm font-bold text-navy-900">
              <input
                type="checkbox"
                className="check"
                checked={showPlain}
                onChange={(event) => setShowPlain(event.target.checked)}
              />
              {t('Show plain-language descriptions')}
            </label>
          </div>

          {data.years.map((year) => (
            <YearSection
              key={year.year_level}
              year={year}
              rowClass={rowClass}
              selectedId={selectedId}
              showPlain={showPlain}
              onSelect={(id) => (selectedId === id ? setSelectedId(null) : select(id))}
            />
          ))}

          <UnitsByCategory rows={unitsByCategory(data.years)} />
          <ReportLink
            type="curriculum"
            id={version.id}
            label={`${program.program_code} ${version.version_name}`}
            className="mt-12 inline-block"
          />
          <PrintDisclaimer site={site.data} address={window.location.href} className="mt-12 hidden print:block" />
        </div>

        <aside className="no-print hidden lg:sticky lg:top-[calc(var(--header-height,0px)+1rem)] lg:block lg:max-h-[calc(100vh-var(--header-height,0px)-2rem)] lg:overflow-y-auto" aria-label={t('Subject details')}>
          {panel ?? <ReadingGuide />}
        </aside>
      </div>

      {panel && (
        <div
          role="region"
          aria-label={t('Subject details')}
          className="no-print fixed inset-x-0 bottom-0 z-40 max-h-[50vh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white px-5 pb-6 pt-4 shadow-[0_-10px_30px_rgb(10_26_64/0.22)] ring-1 ring-rule lg:hidden"
        >
          {panel}
        </div>
      )}
    </div>
  );
}

function YearSection({ year, rowClass, selectedId, showPlain, onSelect }) {
  const headingId = `year-${year.year_level}`;
  return (
    <section aria-labelledby={headingId} className="mt-10">
      <div className="flex items-baseline justify-between gap-4 border-b-2 border-navy-900 pb-2">
        <h2 id={headingId} className="text-3xl">
          {yearLabel(year.year_level)}
        </h2>
        <p className="font-bold text-navy-900">{formatUnits(year.total_units)}</p>
      </div>
      <div className={`mt-6 grid gap-10 ${year.terms.length > 1 ? 'xl:grid-cols-2' : ''}`}>
        {year.terms.map((term) => (
          <TermTable
            key={term.semester}
            year={year}
            term={term}
            rowClass={rowClass}
            selectedId={selectedId}
            showPlain={showPlain}
            onSelect={onSelect}
          />
        ))}
      </div>
    </section>
  );
}

function TermTable({ year, term, rowClass, selectedId, showPlain, onSelect }) {
  const id = termKey(year.year_level, term.semester);
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 id={`${id}-heading`} className="text-xl">
          {semesterLabel(term.semester)}
        </h3>
        <p className="text-sm text-muted">
          {formatUnits(term.total_units)}, {plural(term.subject_count, 'subject')}
        </p>
      </div>
      <table className="curriculum-table mt-2">
        <caption className="sr-only">{termLabel(year.year_level, term.semester)}</caption>
        <thead>
          <tr>
            <th scope="col" className="w-[5.75rem]">
              {t('Code')}
            </th>
            <th scope="col">{t('Subject')}</th>
            <th scope="col" className="w-14 text-right">
              {t('Units')}
            </th>
          </tr>
        </thead>
        <tbody>
          {term.subjects.map((subject) => (
            <tr key={subject.entry_id} id={`entry-${subject.entry_id}`} className={rowClass(subject)}>
              <td className="whitespace-nowrap font-bold text-navy-900">{subject.subject_code}</td>
              <td>
                <button
                  type="button"
                  className="subject-button"
                  aria-pressed={subject.entry_id === selectedId}
                  onClick={() => onSelect(subject.entry_id)}
                >
                  {subject.subject_name}
                </button>
                <SubjectNotes subject={subject} />
                {showPlain && subject.simplified_description && (
                  <p className="mt-1 text-sm text-muted">{subject.simplified_description}</p>
                )}
              </td>
              <td className="text-right font-bold tabular-nums text-navy-900">{formatNumber(subject.units)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function SubjectNotes({ subject }) {
  const tag = categoryTag(subject.category);
  const before = subject.prerequisites.map((item) => item.subject_code).join(', ');
  const with_ = subject.corequisites.map((item) => item.subject_code).join(', ');
  if (!tag && !before && !with_) return null;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
      {tag && <span className="tag tag-muted">{tag}</span>}
      {before && <span>{t('Take first: {subjects}', { subjects: before })}</span>}
      {with_ && <span>{t('Take with: {subjects}', { subjects: with_ })}</span>}
    </p>
  );
}

function SubjectPanel({ entry, index, onSelect, onClose }) {
  const { subject, year, semester } = entry;
  const hasSplit = Number(subject.lecture_units) > 0 || Number(subject.laboratory_units) > 0;
  const noRequisites = subject.prerequisites.length === 0 && subject.corequisites.length === 0;
  return (
    <div aria-live="polite">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-extrabold text-royal-600">{subject.subject_code}</p>
          <h2 className="mt-0.5 text-2xl">{subject.subject_name}</h2>
          <p className="mt-1 text-sm text-muted">{termLabel(year, semester)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="icon-btn shrink-0 text-navy-900 hover:bg-sky-50"
          aria-label={t('Close subject details')}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <div>
          <dt className="label">{t('Units')}</dt>
          <dd className="font-bold text-navy-900">
            {formatNumber(subject.units)}
            {hasSplit && (
              <span className="font-normal text-muted">
                {' '}
                (
                {t('{lecture} lecture, {laboratory} laboratory', {
                  lecture: formatNumber(subject.lecture_units ?? 0),
                  laboratory: formatNumber(subject.laboratory_units ?? 0),
                })}
                )
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="label">{t('Category')}</dt>
          <dd className="font-bold text-navy-900">{categoryLabel(subject.category)}</dd>
        </div>
      </dl>
      {subject.simplified_description && (
        <div className="plain-words mt-4 text-sm">
          <p className="font-bold text-navy-900">{t('In plain words')}</p>
          <p className="mt-1">{subject.simplified_description}</p>
        </div>
      )}
      <Requisites title={t('Take these first')} swatch="needs" items={subject.prerequisites} index={index} onSelect={onSelect} />
      <Requisites title={t('Take at the same time')} swatch="needs" items={subject.corequisites} index={index} onSelect={onSelect} />
      <Requisites title={t('Opens the way to')} swatch="leads" items={subject.required_for} index={index} onSelect={onSelect} />
      {noRequisites && <p className="mt-4 text-sm text-muted">{t('No prerequisites are listed for this subject in this curriculum.')}</p>}
      {subject.notes && <p className="mt-4 text-sm">{subject.notes}</p>}
      <Link to={`/subjects/${subject.subject_id}`} className="btn btn-quiet btn-sm mt-5">
        {t('Open subject page')}
      </Link>
    </div>
  );
}

function Requisites({ title, items, swatch, index, onSelect }) {
  if (!items.length) return null;
  return (
    <div className="mt-5">
      <h3 className="flex items-center gap-2 font-sans text-sm font-bold text-navy-900">
        <span
          aria-hidden="true"
          className={`inline-block h-3 w-5 rounded-sm ${swatch === 'needs' ? 'bg-marker' : 'bg-sky-50 shadow-[inset_0_-2px_0_var(--color-royal-600)]'}`}
        />
        {title}
      </h3>
      <ul className="mt-2 space-y-2">
        {inStudyOrder(items, index).map((item) => {
          const target = index.bySubject.get(item.subject_id);
          return (
            <li key={item.subject_id} className="text-sm">
              {target ? (
                <button type="button" className="subject-button" onClick={() => onSelect(target.subject.entry_id)}>
                  {item.subject_code} {item.subject_name}
                </button>
              ) : (
                <span className="font-bold text-navy-900">
                  {item.subject_code} {item.subject_name}
                </span>
              )}
              {target && <span className="block text-xs text-muted">{termLabel(target.year, target.semester)}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ReadingGuide() {
  return (
    <div className="rounded-lg border border-rule bg-white p-5">
      <h2 className="text-xl">{t('Reading this curriculum')}</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-sm">
        <li>{t('Subjects are grouped by year and term. Units show how heavy each subject is.')}</li>
        <li>
          {rich(
            'Select a subject to highlight the subjects to <needs>take before it</needs> and the ones it <leads>opens the way to</leads>.',
            {
              needs: (text) => <span className="bg-marker px-0.5">{text}</span>,
              leads: (text) => <span className="bg-sky-50 px-0.5 shadow-[inset_0_-2px_0_var(--color-royal-600)]">{text}</span>,
            },
          )}
        </li>
        <li>{t('Turn on plain-language descriptions for a short explanation of each subject.')}</li>
      </ul>
      <p className="mt-4 text-sm">
        <Link to="/info#glossary" className="link">
          {t('What do these terms mean?')}
        </Link>
      </p>
    </div>
  );
}

function UnitsByCategory({ rows }) {
  if (!rows.length) return null;
  const max = Math.max(...rows.map((row) => row.units), 1);
  return (
    <section aria-labelledby="units-heading" className="mt-16">
      <h2 id="units-heading" className="text-3xl">
        {t('Units by subject category')}
      </h2>
      <table className="mt-5 w-full max-w-2xl">
        <caption className="sr-only">{t('Units by subject category')}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">{t('Category')}</th>
            <th scope="col">{t('Share')}</th>
            <th scope="col">{t('Units')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.category} className="border-b border-rule">
              <th scope="row" className="py-2.5 pr-4 text-left align-top font-normal">
                <span className="block font-bold text-navy-900">{categoryLabel(row.category)}</span>
                <span className="block text-xs text-muted">{plural(row.subjects, 'subject')}</span>
              </th>
              <td className="w-1/2 py-2.5 align-middle" aria-hidden="true">
                <span className="block h-3 rounded-r-[4px] bg-royal-600" style={{ width: `${(row.units / max) * 100}%` }} />
              </td>
              <td className="whitespace-nowrap py-2.5 pl-4 text-right align-middle font-bold tabular-nums text-navy-900">
                {formatNumber(row.units)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
