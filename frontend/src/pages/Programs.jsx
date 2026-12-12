import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader, SampleTag } from '../components/Bits.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { maxTermUnits } from '../lib/terms.js';
import { formatUnits, plural, termKey } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

export default function Programs() {
  useTitle(t('Programs'));
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const department = params.get('department') ?? '';
  const departments = useApi('/departments');
  const programs = useApi('/programs', { q: q || undefined, department: department || undefined }, { keepPrevious: true });
  const [compare, setCompare] = useState([]);

  function update(next) {
    const merged = { q, department, ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, value]) => value)), { replace: true });
  }

  function toggleCompare(code) {
    setCompare((list) => {
      if (list.includes(code)) return list.filter((item) => item !== code);
      return list.length >= 3 ? list : [...list, code];
    });
  }

  const list = programs.data ?? [];
  const maxUnits = maxTermUnits(list.flatMap((program) => program.path?.terms ?? []));

  return (
    <div className="page">
      <PageHeader
        title={t('Programs')}
        intro={t('Every program offered at the campus, with how its subjects spread across the years. Select a term bar to open that part of the curriculum.')}
      />

      <form
        role="search"
        className="mt-8 grid gap-4 border-y border-rule py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          update({ q: String(new FormData(event.currentTarget).get('q') ?? '').trim() });
        }}
      >
        <div>
          <label htmlFor="program-q" className="field-label">
            {t('Search programs')}
          </label>
          <input
            id="program-q"
            name="q"
            key={q}
            defaultValue={q}
            type="search"
            className="field"
            placeholder={t('Name, code or focus, for example teaching')}
          />
        </div>
        <div>
          <label htmlFor="program-department" className="field-label">
            {t('Department')}
          </label>
          <select
            id="program-department"
            className="field"
            value={department}
            onChange={(event) => update({ department: event.target.value })}
          >
            <option value="">{t('All departments')}</option>
            {(departments.data ?? []).map((item) => (
              <option key={item.id} value={item.code}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn">
          {t('Search')}
        </button>
      </form>

      {programs.isPending ? (
        <Loading label={t('Loading programs')} />
      ) : programs.isError ? (
        <ErrorState error={programs.error} onRetry={programs.refetch} />
      ) : list.length === 0 ? (
        <EmptyState
          title={q ? t('No programs match “{q}”', { q }) : t('No programs found')}
          action={
            <button type="button" className="btn btn-quiet" onClick={() => setParams({}, { replace: true })}>
              {t('Show all programs')}
            </button>
          }
        >
          {t('Try a shorter word or a program code. Program names are written in full, for example Bachelor of Science in Information Technology.')}
        </EmptyState>
      ) : (
        <>
          <p className="mt-6 text-sm text-muted" aria-live="polite">
            {q
              ? t('{programs} matching “{q}”', { programs: plural(list.length, 'program'), q })
              : plural(list.length, 'program')}
          </p>
          <ul
            className={`mt-2 divide-y divide-rule border-b border-rule transition-opacity ${programs.isPlaceholderData ? 'opacity-60' : ''}`}
          >
            {list.map((program) => (
              <ProgramRow
                key={program.id}
                program={program}
                maxUnits={maxUnits}
                selected={compare.includes(program.program_code)}
                canSelect={compare.length < 3}
                onToggle={() => toggleCompare(program.program_code)}
              />
            ))}
          </ul>
        </>
      )}

      {compare.length > 0 && <CompareTray codes={compare} onClear={() => setCompare([])} />}
    </div>
  );
}

function ProgramRow({ program, maxUnits, selected, canSelect, onToggle }) {
  const code = program.program_code;
  const checkboxId = `compare-${program.id}`;
  return (
    <li className="grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 font-extrabold text-royal-600">
          {code} <SampleTag show={program.is_sample} />
        </p>
        <h2 className="mt-1 text-2xl sm:text-3xl">
          <Link to={`/programs/${code}`} className="hover:underline">
            {program.program_name}
          </Link>
        </h2>
        <p className="mt-1 flex flex-wrap gap-x-5 text-sm text-muted">
          {program.department && <span>{program.department.name}</span>}
          <span>{plural(program.duration_years, 'year')}</span>
        </p>
        {program.overview && <p className="mt-3 line-clamp-3 max-w-prose">{program.overview}</p>}
        {program.skills?.length > 0 && (
          <p className="mt-3 text-sm">
            <span className="font-bold text-navy-900">{t('Skills:')} </span>
            {program.skills.length > 4
              ? t('{skills}, and more', { skills: program.skills.slice(0, 4).join(', ') })
              : program.skills.join(', ')}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-4 lg:items-end">
        {program.path ? (
          <div className="lg:flex lg:flex-col lg:items-end">
            <TermStrip
              terms={program.path.terms}
              size="md"
              maxUnits={maxUnits}
              showYears
              label={t('{program} terms', { program: code })}
              termHref={(term) => `/programs/${code}/curriculum#${termKey(term.year_level, term.semester)}`}
            />
            <p className="mt-2 text-sm text-muted">
              {t('{units} in {subjects}', {
                units: formatUnits(program.path.total_units),
                subjects: plural(program.path.subject_count, 'subject'),
              })}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted">{t('Curriculum not yet published')}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Link to={`/programs/${code}`} className="btn btn-sm">
            {t('View program')}
          </Link>
          {program.path && (
            <Link to={`/programs/${code}/curriculum`} className="btn btn-quiet btn-sm">
              {t('Curriculum')}
            </Link>
          )}
          <label htmlFor={checkboxId} className="ml-1 inline-flex min-h-9 items-center gap-2 text-sm font-bold text-navy-900">
            <input
              id={checkboxId}
              type="checkbox"
              className="check"
              checked={selected}
              disabled={!selected && !canSelect}
              onChange={onToggle}
            />
            {t('Compare')}
          </label>
        </div>
      </div>
    </li>
  );
}

function CompareTray({ codes, onClear }) {
  return (
    <div
      role="region"
      aria-label={t('Programs to compare')}
      className="compare-tray on-navy sticky bottom-4 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-navy-900 px-5 py-3 text-white shadow-lg"
    >
      <p>
        <span className="font-bold">{codes.join(', ')}</span> <span className="text-sky-200">({t('{count} of {max}', { count: codes.length, max: 3 })})</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-quiet btn-sm" onClick={onClear}>
          {t('Clear')}
        </button>
        {codes.length >= 2 ? (
          <Link to={`/compare?programs=${codes.join(',')}`} className="btn btn-royal btn-sm">
            {t('Compare programs')}
          </Link>
        ) : (
          <span className="text-sm text-sky-200">{t('Select one more program')}</span>
        )}
      </div>
    </div>
  );
}
