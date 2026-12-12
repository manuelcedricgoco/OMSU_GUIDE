import { Link, useSearchParams } from 'react-router';
import { Notice, PageHeader, ReportLink, SampleTag } from '../components/Bits.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { plural } from '../lib/format.js';
import { useApi, useScrollToHash, useTitle } from '../lib/hooks.js';
import { rich, t } from '../lib/i18n.js';

function groupByProgram(careers) {
  const groups = new Map();
  for (const career of careers) {
    const code = career.program.program_code;
    const group = groups.get(code) ?? { program: career.program, careers: [] };
    group.careers.push(career);
    groups.set(code, group);
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      careers: group.careers.sort(
        (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0) || a.career_title.localeCompare(b.career_title),
      ),
    }))
    .sort((a, b) => a.program.program_name.localeCompare(b.program.program_name));
}

export default function Careers() {
  useTitle(t('Careers'));
  const [params, setParams] = useSearchParams();
  const program = params.get('program') ?? '';
  const q = params.get('q') ?? '';
  const programs = useApi('/programs');
  const careers = useApi('/careers', { program: program || undefined, q: q || undefined }, { keepPrevious: true });
  useScrollToHash(Boolean(careers.data) && !careers.isPlaceholderData);

  function update(next) {
    const merged = { program, q, ...next };
    setParams(Object.fromEntries(Object.entries(merged).filter(([, value]) => value)), { replace: true });
  }

  const groups = groupByProgram(careers.data ?? []);
  const regulatedCount = (careers.data ?? []).filter((career) => career.is_regulated).length;

  return (
    <div className="page">
      <PageHeader
        title={t('Careers')}
        intro={t('Jobs that graduates of each program can work toward, the skills they use, and the places they work.')}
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
          <label htmlFor="career-q" className="field-label">
            {t('Search careers')}
          </label>
          <input
            id="career-q"
            name="q"
            key={q}
            defaultValue={q}
            type="search"
            className="field"
            placeholder={t('Job title or field, for example teacher or banking')}
          />
        </div>
        <div>
          <label htmlFor="career-program" className="field-label">
            {t('Program')}
          </label>
          <select id="career-program" className="field" value={program} onChange={(event) => update({ program: event.target.value })}>
            <option value="">{t('All programs')}</option>
            {(programs.data ?? []).map((item) => (
              <option key={item.id} value={item.program_code}>
                {item.program_code}: {item.program_name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn">
          {t('Search')}
        </button>
      </form>

      {careers.isPending ? (
        <Loading label={t('Loading careers')} />
      ) : careers.isError ? (
        <ErrorState
          error={careers.error}
          onRetry={careers.refetch}
          title={careers.error.status === 404 ? t('Program not found') : undefined}
        />
      ) : groups.length === 0 ? (
        <EmptyState
          title={q ? t('No careers match “{q}”', { q }) : t('No careers listed yet')}
          action={
            <button type="button" className="btn btn-quiet" onClick={() => setParams({}, { replace: true })}>
              {t('Show all careers')}
            </button>
          }
        >
          {t('Try a broader word, such as the field you are interested in.')}
        </EmptyState>
      ) : (
        <div className={`transition-opacity ${careers.isPlaceholderData ? 'opacity-60' : ''}`}>
          <p className="mt-6 text-sm text-muted" aria-live="polite">
            {t('{careers} across {programs}', {
              careers: plural(careers.data.length, 'career'),
              programs: plural(groups.length, 'program'),
            })}
          </p>
          {regulatedCount > 0 && (
            <Notice className="mt-4 max-w-3xl text-sm">
              <p>
                {rich(
                  'Careers marked <license>License required</license> can only be practiced after passing a licensure examination. The note under each one says which.',
                  { license: (text) => <span className="tag tag-license">{text}</span> },
                )}
              </p>
            </Notice>
          )}
          {groups.map((group) => (
            <section key={group.program.program_code} aria-labelledby={`careers-${group.program.program_code}`} className="mt-12">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b-2 border-navy-900 pb-2">
                <h2 id={`careers-${group.program.program_code}`} className="text-2xl sm:text-3xl">
                  {group.program.program_name}
                </h2>
                <Link to={`/programs/${group.program.program_code}`} className="link text-sm font-bold">
                  {t('About {program}', { program: group.program.program_code })}
                </Link>
              </div>
              <ul className="divide-y divide-rule">
                {group.careers.map((career) => (
                  <CareerEntry key={career.id} career={career} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <ReportLink label={t('Careers')} className="mt-12 inline-block" />
    </div>
  );
}

function CareerEntry({ career }) {
  return (
    <li id={`career-${career.id}`} className="grid gap-x-10 gap-y-3 py-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div>
        <h3 className="flex flex-wrap items-center gap-2 text-xl">
          {career.career_title}
          {career.is_regulated && <span className="tag tag-license">{t('License required')}</span>}
          <SampleTag show={career.is_sample} />
        </h3>
        {career.industry && <p className="mt-0.5 text-sm text-muted">{career.industry}</p>}
        {career.description && <p className="mt-2 max-w-prose">{career.description}</p>}
        {career.is_regulated && career.regulation_note && (
          <Notice tone="caution" className="mt-3 text-sm">
            <p>{career.regulation_note}</p>
          </Notice>
        )}
      </div>
      <dl className="space-y-3 text-sm">
        {career.required_skills?.length > 0 && (
          <div>
            <dt className="label">{t('Skills used')}</dt>
            <dd>{career.required_skills.join(', ')}</dd>
          </div>
        )}
        {career.workplace_examples?.length > 0 && (
          <div>
            <dt className="label">{t('Where people work')}</dt>
            <dd>{career.workplace_examples.join(', ')}</dd>
          </div>
        )}
      </dl>
    </li>
  );
}
