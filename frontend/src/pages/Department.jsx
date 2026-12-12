import { Link, useParams } from 'react-router';
import { Breadcrumbs, ContactDetails, ReportLink, SampleTag, Section } from '../components/Bits.jsx';
import { ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { OFFICE_TYPES, formatUnits, plural, termKey } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';
import { maxTermUnits } from '../lib/terms.js';

export default function Department() {
  const { code } = useParams();
  const department = useApi(`/departments/${encodeURIComponent(code)}`);
  // The program list carries each curriculum's term loads for the strips.
  const programs = useApi('/programs', { department: code }, { enabled: Boolean(department.data) });
  useTitle(department.data?.name ?? t('Department'));

  if (department.isPending) {
    return (
      <div className="page">
        <Loading label={t('Loading department')} />
      </div>
    );
  }
  if (department.isError) {
    return (
      <div className="page">
        <ErrorState
          error={department.error}
          onRetry={department.refetch}
          title={department.error.status === 404 ? t('Department not found') : undefined}
        />
      </div>
    );
  }

  const d = department.data;
  const pathsLoaded = Boolean(programs.data);
  const list = programs.data ?? d.programs;
  const maxUnits = maxTermUnits(list.flatMap((program) => program.path?.terms ?? []));
  const hasContacts = d.location || d.contact_email || d.contact_number;

  return (
    <div className="page">
      <Breadcrumbs items={[{ to: '/directory', label: t('Directory') }, { label: d.code }]} />
      <header className="mt-6">
        <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-royal-600">
          {d.code} <SampleTag show={d.is_sample} />
        </p>
        <h1 className="page-title mt-1 max-w-4xl">{d.name}</h1>
        {d.description && <p className="reading mt-4 whitespace-pre-line">{d.description}</p>}
      </header>

      <div className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="department-programs">
          <h2 id="department-programs" className="text-2xl">
            {t('Programs')}
          </h2>
          {list.length === 0 ? (
            <p className="mt-3 text-muted">{t('No programs of this department are listed on OMSU-GUIDE yet.')}</p>
          ) : (
            <ul className="mt-2 divide-y divide-rule border-b border-rule">
              {list.map((program) => (
                <li key={program.id} className="py-6">
                  <p className="flex flex-wrap items-center gap-2 font-extrabold text-royal-600">
                    {program.program_code} <SampleTag show={program.is_sample} />
                  </p>
                  <h3 className="mt-0.5 text-xl sm:text-2xl">
                    <Link to={`/programs/${program.program_code}`} className="hover:underline">
                      {program.program_name}
                    </Link>
                  </h3>
                  {program.overview && <p className="mt-2 line-clamp-2 max-w-prose">{program.overview}</p>}
                  {pathsLoaded &&
                    (program.path ? (
                      <div className="mt-4">
                        <TermStrip
                          terms={program.path.terms}
                          maxUnits={maxUnits}
                          showYears
                          label={t('{program} terms', { program: program.program_code })}
                          termHref={(term) => `/programs/${program.program_code}/curriculum#${termKey(term.year_level, term.semester)}`}
                        />
                        <p className="mt-2 text-sm text-muted">
                          {t('{units} in {subjects} over {years}', {
                            units: formatUnits(program.path.total_units),
                            subjects: plural(program.path.subject_count, 'subject'),
                            years: plural(program.duration_years, 'year'),
                          })}
                        </p>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-muted">{t('Curriculum not yet published')}</p>
                    ))}
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="space-y-12">
          {hasContacts && (
            <Section title={t('Contact the department')}>
              <ContactDetails location={d.location} email={d.contact_email} phone={d.contact_number} />
            </Section>
          )}
          {d.offices?.length > 0 && (
            <Section title={t('Offices')}>
              <ul className="space-y-6">
                {d.offices.map((office) => (
                  <li key={office.id}>
                    <p className="font-bold text-navy-900">
                      <Link to={`/directory#office-${office.id}`} className="hover:underline">
                        {office.name}
                      </Link>
                    </p>
                    <p className="text-sm text-muted">{t(OFFICE_TYPES[office.office_type] ?? OFFICE_TYPES.office)}</p>
                    <ContactDetails
                      className="mt-2"
                      location={office.location}
                      hours={office.office_hours}
                      email={office.contact_email}
                      phone={office.contact_number}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <ReportLink type="department" id={d.id} label={`${d.code} ${d.name}`} />
        </aside>
      </div>
    </div>
  );
}
