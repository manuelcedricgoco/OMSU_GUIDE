import { Link, useSearchParams } from 'react-router';
import { Notice, PageHeader } from '../components/Bits.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { maxTermUnits } from '../lib/terms.js';
import { categoryLabel, formatList, formatNumber, formatSchoolYear, plural } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

const MAX_PROGRAMS = 3;

function parseCodes(value) {
  const seen = new Set();
  const codes = [];
  for (const code of (value ?? '').split(',').map((item) => item.trim()).filter(Boolean)) {
    if (seen.has(code.toLowerCase())) continue;
    seen.add(code.toLowerCase());
    codes.push(code);
  }
  return codes.slice(0, MAX_PROGRAMS);
}

export default function Compare() {
  useTitle(t('Compare programs'));
  const [params, setParams] = useSearchParams();
  const codes = parseCodes(params.get('programs'));
  const programs = useApi('/programs');
  const comparison = useApi('/compare', { programs: codes.join(',') }, { enabled: codes.length >= 2, keepPrevious: true });

  const isChosen = (code) => codes.some((item) => item.toLowerCase() === code.toLowerCase());
  function toggle(code) {
    const next = isChosen(code)
      ? codes.filter((item) => item.toLowerCase() !== code.toLowerCase())
      : codes.length >= MAX_PROGRAMS
        ? codes
        : [...codes, code];
    setParams(next.length ? { programs: next.join(',') } : {}, { replace: true });
  }

  const paths = new Map((programs.data ?? []).map((program) => [program.program_code.toLowerCase(), program.path]));

  return (
    <div className="page">
      <PageHeader
        title={t('Compare programs')}
        intro={t('Choose two or three programs to see them side by side: how long they take, how the units are spread, and where they lead.')}
      />

      <fieldset className="mt-8">
        <legend className="field-label">
          {t('Programs to compare')}{' '}
          <span className="font-normal text-muted">
            ({t('{count} of {max} selected', { count: codes.length, max: MAX_PROGRAMS })})
          </span>
        </legend>
        {programs.isPending ? (
          <Loading label={t('Loading programs')} />
        ) : programs.isError ? (
          <ErrorState error={programs.error} onRetry={programs.refetch} />
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {programs.data.map((program) => {
              const checked = isChosen(program.program_code);
              const disabled = !checked && codes.length >= MAX_PROGRAMS;
              return (
                <label
                  key={program.id}
                  className={`flex gap-3 rounded-lg border-2 p-3 ${checked ? 'border-royal-600 bg-sky-50' : 'border-rule bg-white'} ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-sky-300'}`}
                >
                  <input
                    type="checkbox"
                    className="check mt-1 shrink-0"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => toggle(program.program_code)}
                  />
                  <span className="min-w-0">
                    <span className="block font-extrabold text-navy-900">{program.program_code}</span>
                    <span className="block text-sm leading-snug">{program.program_name}</span>
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>

      {codes.length < 2 ? (
        <EmptyState title={t('Choose at least two programs')}>
          {t('Select programs above. You can compare up to three at a time, and the link to this page keeps your choice, so you can share it.')}
        </EmptyState>
      ) : comparison.isPending ? (
        <Loading label={t('Comparing programs')} />
      ) : comparison.isError ? (
        <ErrorState error={comparison.error} onRetry={comparison.refetch} />
      ) : (
        <ComparisonTable data={comparison.data} paths={paths} dim={comparison.isPlaceholderData} />
      )}
    </div>
  );
}

function CompareRow({ label, programs, render }) {
  return (
    <div className="compare-row">
      <div className="compare-label">{label}</div>
      {programs.map((program) => (
        <div key={program.program_id} className="min-w-0 text-sm sm:text-base">
          {render(program)}
        </div>
      ))}
    </div>
  );
}

/** Categories in one order for every program, largest overall first, so each row lines up across columns. */
function categoryOrder(programs) {
  const totals = new Map();
  for (const program of programs) {
    for (const row of program.curriculum?.units_by_category ?? []) {
      totals.set(row.category, (totals.get(row.category) ?? 0) + (Number(row.units) || 0));
    }
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([category]) => category);
}

function CategoryBars({ rows, order, max }) {
  if (!rows?.length) return <span className="text-muted">{t('Not available')}</span>;
  const byCategory = new Map(rows.map((row) => [row.category, row]));
  return (
    <ul className="space-y-2 text-sm">
      {order.map((category) => {
        const row = byCategory.get(category);
        return (
          <li key={category}>
            <div className="flex justify-between gap-2">
              <span className={row ? undefined : 'text-muted'}>{categoryLabel(category)}</span>
              <span className="font-bold tabular-nums text-navy-900">{row ? formatNumber(row.units) : '—'}</span>
            </div>
            <span
              aria-hidden="true"
              className="mt-0.5 block h-1.5 rounded-r-[4px] bg-royal-600"
              style={{ width: `${row ? (row.units / max) * 100 : 0}%` }}
            />
          </li>
        );
      })}
    </ul>
  );
}

function NotPublished() {
  return <span className="text-muted">{t('Curriculum not yet published')}</span>;
}

function ComparisonTable({ data, paths, dim }) {
  const list = data.programs;
  const allTerms = list.flatMap((program) => paths.get(program.program_code.toLowerCase())?.terms ?? []);
  const maxUnits = maxTermUnits(allTerms);
  const maxCategoryUnits = Math.max(1, ...list.flatMap((program) => program.curriculum?.units_by_category?.map((row) => row.units) ?? []));
  const categories = categoryOrder(list);

  return (
    <div className={`mt-10 transition-opacity ${dim ? 'opacity-60' : ''}`} style={{ '--cols': list.length }}>
      <div className="compare-row sticky top-[var(--header-height,0px)] z-10 border-t-0 bg-paper py-3">
        <div className="hidden md:block" />
        {list.map((program) => (
          <div key={program.program_id} className="min-w-0">
            <p className="font-extrabold text-royal-600">{program.program_code}</p>
            <h2 className="text-base leading-snug sm:text-lg">
              <Link to={`/programs/${program.program_code}`} className="hover:underline">
                {program.program_name}
              </Link>
            </h2>
          </div>
        ))}
      </div>

      <CompareRow label={t('Department')} programs={list} render={(program) => program.department?.name ?? '—'} />
      <CompareRow label={t('Length')} programs={list} render={(program) => plural(program.duration_years, 'year')} />
      <CompareRow
        label={t('Term by term')}
        programs={list}
        render={(program) => {
          const path = paths.get(program.program_code.toLowerCase());
          return path ? (
            <TermStrip terms={path.terms} size="sm" maxUnits={maxUnits} label={t('{program} terms', { program: program.program_code })} />
          ) : (
            <NotPublished />
          );
        }}
      />
      <CompareRow
        label={t('Curriculum')}
        programs={list}
        render={(program) =>
          program.curriculum ? (
            <>
              {program.curriculum.version_name}
              <span className="block text-sm text-muted">
                {t('Effective {year}', { year: formatSchoolYear(program.curriculum.effective_school_year) })}
              </span>
            </>
          ) : (
            <NotPublished />
          )
        }
      />
      <CompareRow
        label={t('Total units')}
        programs={list}
        render={(program) => (program.curriculum ? <strong>{formatNumber(program.curriculum.total_units)}</strong> : '—')}
      />
      <CompareRow
        label={t('Subjects')}
        programs={list}
        render={(program) => (program.curriculum ? formatNumber(program.curriculum.subject_count) : '—')}
      />
      <CompareRow
        label={t('Practicum or on-the-job training')}
        programs={list}
        render={(program) => (program.curriculum ? (program.curriculum.has_practicum ? t('Included') : t('Not listed')) : '—')}
      />
      <CompareRow
        label={t('Units by category')}
        programs={list}
        render={(program) => (
          <CategoryBars rows={program.curriculum?.units_by_category} order={categories} max={maxCategoryUnits} />
        )}
      />
      <CompareRow label={t('Focus')} programs={list} render={(program) => program.educational_focus ?? '—'} />
      <CompareRow
        label={t('Skills you build')}
        programs={list}
        render={(program) =>
          program.skills?.length ? (
            <ul className="list-disc space-y-0.5 pl-4">
              {program.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          ) : (
            '—'
          )
        }
      />
      <CompareRow
        label={t('Careers')}
        programs={list}
        render={(program) =>
          program.careers?.length ? (
            <ul className="space-y-1.5">
              {program.careers.map((career) => (
                <li key={career.id}>
                  {career.career_title}
                  {career.is_regulated && <span className="tag tag-license ml-1.5">{t('License')}</span>}
                </li>
              ))}
            </ul>
          ) : (
            '—'
          )
        }
      />
      <CompareRow
        label={t('Sample major subjects')}
        programs={list}
        render={(program) =>
          program.curriculum?.sample_major_subjects?.length ? (
            <ul className="space-y-1">
              {program.curriculum.sample_major_subjects.map((subject) => (
                <li key={subject.subject_id}>
                  <Link to={`/subjects/${subject.subject_id}`} className="link">
                    {subject.subject_code}
                  </Link>{' '}
                  {subject.subject_name}
                </li>
              ))}
            </ul>
          ) : (
            '—'
          )
        }
      />
      <CompareRow
        label={t('Admission requirements')}
        programs={list}
        render={(program) => <span className="whitespace-pre-line">{program.admission_requirements ?? '—'}</span>}
      />

      {data.shared_subjects?.length > 0 && (
        <section aria-labelledby="shared-heading" className="mt-12 border-t-2 border-navy-900 pt-6">
          <h2 id="shared-heading" className="text-2xl">
            {t('Subjects these programs share')}
          </h2>
          <p className="mt-2 text-muted">
            {t('{subjects} appear in more than one of these curricula. Most are general education subjects.', {
              subjects: plural(data.shared_subjects.length, 'subject'),
            })}
          </p>
          <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {data.shared_subjects.map((subject) => (
              <li key={subject.subject_id} className="text-sm">
                <Link to={`/subjects/${subject.subject_id}`} className="link font-bold">
                  {subject.subject_code}
                </Link>{' '}
                {subject.subject_name}
                {subject.programs.length < list.length && (
                  <span className="block text-xs text-muted">{t('In {programs}', { programs: formatList(subject.programs) })}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Notice tone="caution" className="mt-10 text-sm">
        {t('Admission requirements and curricula can change. Confirm them with the Admission Office and the department before you decide.')}
      </Notice>
    </div>
  );
}
