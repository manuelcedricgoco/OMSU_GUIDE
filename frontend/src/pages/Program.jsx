import { Link, useParams } from 'react-router';
import { Breadcrumbs, DocumentLink, Fact, Notice, ReportLink, SampleTag, SavedCopy, Section } from '../components/Bits.jsx';
import { ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { termsFromYears } from '../lib/terms.js';
import { formatNumber, formatSchoolYear, plural, termKey } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { rich, t } from '../lib/i18n.js';

export default function Program() {
  const { code } = useParams();
  const path = `/programs/${encodeURIComponent(code)}`;
  const program = useApi(path);
  const curriculum = useApi(`${path}/curriculum`, undefined, { enabled: Boolean(program.data) });
  useTitle(program.data ? `${program.data.program_name} (${program.data.program_code})` : t('Program'));

  if (program.isPending) {
    return (
      <div className="page">
        <Loading label={t('Loading program')} />
      </div>
    );
  }
  if (program.isError) {
    return (
      <div className="page">
        <ErrorState
          error={program.error}
          onRetry={program.refetch}
          title={program.error.status === 404 ? t('Program not found') : undefined}
        />
      </div>
    );
  }

  const p = program.data;
  const c = curriculum.data;
  const unpublished = curriculum.isError && curriculum.error?.status === 404;

  return (
    <div className="page">
      <Breadcrumbs items={[{ to: '/programs', label: t('Programs') }, { label: p.program_code }]} />
      <SavedCopy at={program.savedAt ?? curriculum.savedAt} className="mt-4" />

      <header className="mt-6">
        <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-royal-600">
          {p.program_code} <SampleTag show={p.is_sample} />
        </p>
        <h1 className="page-title mt-1 max-w-4xl">{p.program_name}</h1>
        {p.department && (
          <p className="mt-3 text-lg">
            <Link to={`/departments/${p.department.code}`} className="link">
              {p.department.name}
            </Link>
          </p>
        )}
        <dl className="mt-8 flex flex-wrap gap-x-10 gap-y-4 border-y border-rule py-5">
          <Fact label={t('Length')}>{plural(p.duration_years, 'year')}</Fact>
          {c && <Fact label={t('Total units')}>{formatNumber(c.total_units)}</Fact>}
          {c && <Fact label={t('Subjects')}>{formatNumber(c.subject_count)}</Fact>}
          {c && (
            <Fact label={t('Curriculum')}>
              {c.version.version_name}
              <span className="block text-sm font-normal text-muted">
                {t('Effective {year}', { year: formatSchoolYear(c.version.effective_school_year) })}
              </span>
            </Fact>
          )}
        </dl>
      </header>

      <section aria-labelledby="terms-heading" className="mt-10">
        <h2 id="terms-heading" className="text-2xl">
          {t('Term by term')}
        </h2>
        {curriculum.isPending && <Loading label={t('Loading curriculum')} />}
        {unpublished && (
          <p className="mt-3 max-w-prose text-muted">
            {t('The curriculum for this program has not been published on OMSU-GUIDE yet. Ask the department for the current list of subjects.')}
          </p>
        )}
        {curriculum.isError && !unpublished && <ErrorState error={curriculum.error} onRetry={curriculum.refetch} />}
        {c && (
          <div className="mt-5 flex flex-wrap items-end gap-x-12 gap-y-6">
            <TermStrip
              terms={termsFromYears(c.years)}
              size="lg"
              showYears
              label={t('{program} terms', { program: p.program_code })}
              termHref={(term) => `/programs/${p.program_code}/curriculum#${termKey(term.year_level, term.semester)}`}
            />
            <div className="max-w-xs">
              <p className="text-sm text-muted">
                {t('Each bar is one term; taller bars mean more units and lighter bars are summer terms. Select a bar to see that term’s subjects.')}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link to={`/programs/${p.program_code}/curriculum`} className="btn btn-royal">
                  {t('View full curriculum')}
                </Link>
                <Link to={`/compare?programs=${p.program_code}`} className="btn btn-quiet">
                  {t('Compare')}
                </Link>
                <Link to={`/guide?programs=${p.program_code}`} className="btn btn-quiet">
                  {t('Make a printable guide')}
                </Link>
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="mt-16 grid gap-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-12">
          {p.overview && (
            <Section title={t('About the program')}>
              <p className="reading whitespace-pre-line">{p.overview}</p>
            </Section>
          )}
          {p.educational_focus && (
            <Section title={t('What you will focus on')}>
              <p className="reading whitespace-pre-line">{p.educational_focus}</p>
            </Section>
          )}
          {p.objectives?.length > 0 && (
            <Section title={t('Program goals')}>
              <ul className="reading list-disc space-y-2 pl-6">
                {p.objectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
            </Section>
          )}
          {p.skills?.length > 0 && (
            <Section title={t('Skills you will build')}>
              <ul className="flex flex-wrap gap-2">
                {p.skills.map((skill) => (
                  <li key={skill} className="rounded-md bg-sky-100 px-3 py-1.5 font-bold text-navy-900">
                    {skill}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {p.admission_requirements && (
            <Section title={t('Admission requirements')}>
              <p className="reading whitespace-pre-line">{p.admission_requirements}</p>
              <Notice tone="caution" className="mt-4 text-sm">
                {rich('Requirements can change each school year. Confirm them with the <a>Admission Office</a> before you apply.', {
                  a: (text) => (
                    <Link to="/directory" className="font-bold underline">
                      {text}
                    </Link>
                  ),
                })}
              </Notice>
            </Section>
          )}
        </div>

        <aside className="space-y-12">
          <CareersSummary program={p} />
          {p.interest_areas?.length > 0 && (
            <Section title={t('Fits interests in')}>
              <ul className="space-y-1.5">
                {p.interest_areas.map((area) => (
                  <li key={area.id} className="font-bold text-navy-900">
                    {area.name}
                  </li>
                ))}
              </ul>
              <Link to="/interest-check" className="link mt-3 inline-block text-sm font-bold">
                {t('Take the interest check')}
              </Link>
            </Section>
          )}
          {p.documents?.length > 0 && (
            <Section title={t('Official documents')}>
              <ul className="space-y-5">
                {p.documents.map((document) => (
                  <li key={document.id}>
                    <DocumentLink document={document} />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {p.related_programs?.length > 0 && (
            <Section title={t('Also in this department')}>
              <ul className="space-y-2">
                {p.related_programs.map((related) => (
                  <li key={related.id}>
                    <Link to={`/programs/${related.program_code}`} className="link">
                      {related.program_name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <ReportLink type="program" id={p.id} label={`${p.program_code} ${p.program_name}`} />
        </aside>
      </div>
    </div>
  );
}

function CareersSummary({ program }) {
  if (!program.careers?.length && !program.career_overview) return null;
  return (
    <Section title={t('Where it can lead')}>
      {program.career_overview && <p>{program.career_overview}</p>}
      {program.careers?.length > 0 && (
        <ul className="mt-4 divide-y divide-rule border-y border-rule">
          {program.careers.map((career) => (
            <li key={career.id} className="py-3">
              <p className="font-bold text-navy-900">{career.career_title}</p>
              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-muted">
                {career.industry}
                {career.is_regulated && <span className="tag tag-license">{t('License required')}</span>}
              </p>
            </li>
          ))}
        </ul>
      )}
      <Link to={`/careers?program=${program.program_code}`} className="link mt-3 inline-block text-sm font-bold">
        {t('Career details and licenses')}
      </Link>
    </Section>
  );
}
