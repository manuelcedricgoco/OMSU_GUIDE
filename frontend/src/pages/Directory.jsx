import { Link } from 'react-router';
import { ContactDetails, PageHeader, ReportLink, SampleTag } from '../components/Bits.jsx';
import { EmptyState, ErrorState, Loading } from '../components/States.jsx';
import { useApi, useScrollToHash, useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';

const GROUPS = [
  { type: 'office', title: msg('Offices') },
  { type: 'service', title: msg('Student services') },
  { type: 'facility', title: msg('Facilities') },
];

export default function Directory() {
  useTitle(t('Campus directory'));
  const directory = useApi('/directory');
  useScrollToHash(Boolean(directory.data));

  return (
    <div className="page">
      <PageHeader
        title={t('Campus directory')}
        intro={t('Where to go and who to ask: campus offices, student services and the academic departments, with their hours and contact details.')}
      />
      {directory.isPending ? (
        <Loading label={t('Loading the directory')} />
      ) : directory.isError ? (
        <ErrorState error={directory.error} onRetry={directory.refetch} />
      ) : (
        <DirectoryContent offices={directory.data.offices} departments={directory.data.departments} />
      )}
    </div>
  );
}

function DirectoryContent({ offices, departments }) {
  const groups = GROUPS.map((group) => ({ ...group, items: offices.filter((office) => office.office_type === group.type) })).filter(
    (group) => group.items.length > 0,
  );
  const known = new Set(GROUPS.map((group) => group.type));
  const others = offices.filter((office) => !known.has(office.office_type));
  if (others.length) groups.push({ type: 'other', title: msg('Other offices'), items: others });

  return (
    <>
      <nav aria-label={t('On this page')} className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-bold">
        {groups.map((group) => (
          <a key={group.type} href={`#group-${group.type}`} className="link">
            {t(group.title)}
          </a>
        ))}
        <a href="#departments" className="link">
          {t('Academic departments')}
        </a>
      </nav>

      {groups.length === 0 && <EmptyState title={t('No offices listed yet')}>{t('Campus offices will appear here once they are added.')}</EmptyState>}

      {groups.map((group) => (
        <section key={group.type} id={`group-${group.type}`} aria-labelledby={`heading-${group.type}`} className="mt-12">
          <h2 id={`heading-${group.type}`} className="border-b-2 border-navy-900 pb-2 text-3xl">
            {t(group.title)}
          </h2>
          <ul className="divide-y divide-rule">
            {group.items.map((office) => (
              <li
                key={office.id}
                id={`office-${office.id}`}
                className="grid gap-x-10 gap-y-4 py-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"
              >
                <div>
                  <h3 className="flex flex-wrap items-center gap-2 text-xl">
                    {office.name} <SampleTag show={office.is_sample} />
                  </h3>
                  {office.department && (
                    <p className="mt-0.5 text-sm">
                      <Link to={`/departments/${office.department.code}`} className="link">
                        {office.department.name}
                      </Link>
                    </p>
                  )}
                  {office.description && <p className="mt-2 max-w-prose">{office.description}</p>}
                  {office.services?.length > 0 && (
                    <>
                      <h4 className="mt-3 font-sans text-sm font-bold text-navy-900">{t('Services')}</h4>
                      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm">
                        {office.services.map((service) => (
                          <li key={service}>{service}</li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
                <ContactDetails
                  location={office.location}
                  hours={office.office_hours}
                  email={office.contact_email}
                  phone={office.contact_number}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section id="departments" aria-labelledby="heading-departments" className="mt-12">
        <h2 id="heading-departments" className="border-b-2 border-navy-900 pb-2 text-3xl">
          {t('Academic departments')}
        </h2>
        <ul className="divide-y divide-rule">
          {departments.map((department) => (
            <li key={department.id} className="grid gap-x-10 gap-y-4 py-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-xl">
                  <Link to={`/departments/${department.code}`} className="hover:underline">
                    {department.name}
                  </Link>
                  <SampleTag show={department.is_sample} />
                </h3>
                {department.description && <p className="mt-2 line-clamp-3 max-w-prose">{department.description}</p>}
                <Link to={`/departments/${department.code}`} className="link mt-2 inline-block text-sm font-bold">
                  {t('Programs and offices of {department}', { department: department.code })}
                </Link>
              </div>
              <ContactDetails location={department.location} email={department.contact_email} phone={department.contact_number} />
            </li>
          ))}
        </ul>
      </section>
      <ReportLink label={t('Campus directory')} className="mt-12 inline-block" />
    </>
  );
}
