import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { SearchForm } from '../components/SearchForm.jsx';
import { ErrorState, Loading } from '../components/States.jsx';
import { TermStrip } from '../components/TermStrip.jsx';
import { maxTermUnits } from '../lib/terms.js';
import { ANNOUNCEMENT_CATEGORIES, formatDate, formatUnits, plural } from '../lib/format.js';
import { useApi, useSite, useTitle } from '../lib/hooks.js';
import { msg, t } from '../lib/i18n.js';

// The strips grow once per visit; coming back to the home page shows them at rest.
let stripsHaveGrown = false;

function splitSentences(text) {
  return text.match(/[^.!?]+[.!?]*/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
}

export default function Home() {
  useTitle(null);
  const site = useSite();
  const home = useApi('/home');
  const [animate] = useState(() => !stripsHaveGrown);
  useEffect(() => {
    if (home.data) stripsHaveGrown = true;
  }, [home.data]);

  const tagline = t(site.data?.tagline || msg('Know Your Course. Understand Your Future.'));
  const campus = site.data?.campus_name || 'Mamburao Campus';
  const stats = home.data?.stats;

  return (
    <>
      <section className="on-navy bg-navy-900 text-white">
        <div className="page pb-14 pt-10 sm:pt-16">
          <h1 className="hero-title max-w-4xl text-white">
            {splitSentences(tagline).map((sentence, position) => (
              <Fragment key={sentence}>
                {/* The space keeps the sentences apart when read aloud. */}
                {position > 0 && ' '}
                <span className="block">{sentence}</span>
              </Fragment>
            ))}
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-sky-100">
            {t('See what each program at {campus} teaches, term by term, and where it can lead.', { campus })}
            {stats &&
              ` ${t('{programs}, {subjects} and {careers} to explore.', {
                programs: plural(stats.programs, 'program'),
                subjects: plural(stats.subjects, 'subject'),
                careers: plural(stats.careers, 'career path'),
              })}`}
          </p>
          <SearchForm tone="navy" size="lg" className="mt-8 max-w-2xl" inputId="home-search" />
          {home.isPending && <Loading label={t('Loading programs')} tone="navy" className="mt-8" />}
          {home.isError && <ErrorState error={home.error} onRetry={home.refetch} tone="navy" />}
          {home.data && <ProgramShapes programs={home.data.programs} animate={animate} />}
        </div>
      </section>
      {home.data && <HomeDetails home={home.data} />}
    </>
  );
}

function ProgramShapes({ programs, animate }) {
  const maxUnits = maxTermUnits(programs.flatMap((program) => program.path?.terms ?? []));
  return (
    <div className="mt-14 border-t border-white/20 pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2">
        <h2 className="text-2xl text-white sm:text-3xl">{t('Every program, term by term')}</h2>
        <p className="max-w-md text-sm text-sky-200">
          {t('Each bar is one term. Taller bars mean more units; lighter bars are summer terms.')}
        </p>
      </div>
      {programs.length === 0 ? (
        <p className="mt-6 text-sky-100">{t('No programs have been published yet.')}</p>
      ) : (
        <ul className="mt-4 divide-y divide-white/10">
          {programs.map((program, row) => (
            <li key={program.id}>
              <Link to={`/programs/${program.program_code}`} className="program-shape group">
                <span className="program-shape-code">{program.program_code}</span>
                <span className="program-shape-name">
                  <span className="block font-display text-lg leading-snug text-white group-hover:underline sm:text-xl">
                    {program.program_name}
                  </span>
                  <span className="mt-0.5 block text-sm text-sky-200">{program.department?.name}</span>
                </span>
                {program.path ? (
                  <>
                    <TermStrip
                      className="program-shape-strip"
                      terms={program.path.terms}
                      tone="navy"
                      maxUnits={maxUnits}
                      animate={animate}
                      row={row}
                      label={`${t('{program} curriculum', { program: program.program_code })}, ${formatUnits(program.path.total_units)}`}
                    />
                    <span className="program-shape-units">{formatUnits(program.path.total_units)}</span>
                  </>
                ) : (
                  <span className="program-shape-strip text-sm text-sky-200">{t('Curriculum not yet published')}</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Way({ to, question, action, children }) {
  return (
    <div className="border-t-2 border-navy-900 pt-4">
      <h3 className="text-xl">{question}</h3>
      <p className="mt-2 text-muted">{children}</p>
      <Link to={to} className="link mt-3 inline-block font-bold">
        {action}
      </Link>
    </div>
  );
}

function HomeDetails({ home }) {
  const codesByDepartment = new Map();
  for (const program of home.programs) {
    const id = program.department?.id;
    if (!id) continue;
    codesByDepartment.set(id, [...(codesByDepartment.get(id) ?? []), program.program_code]);
  }

  return (
    <div className="page">
      <section aria-labelledby="ways-heading" className="grid gap-10 py-14 md:grid-cols-3">
        <h2 id="ways-heading" className="sr-only">
          {t('Ways to explore')}
        </h2>
        <Way to="/interest-check" question={t('Not sure what to take?')} action={t('Take the interest check')}>
          {t('Answer a few short questions about what you enjoy and see which programs connect with your interests.')}
        </Way>
        <Way to="/compare" question={t('Choosing between programs?')} action={t('Compare programs')}>
          {t('Put up to three programs side by side: units, subjects, practicum and careers.')}
        </Way>
        <Way to="/careers" question={t('Thinking about work after college?')} action={t('Browse careers')}>
          {t('See the jobs each program can lead to, including the ones that need a professional license.')}
        </Way>
      </section>

      <div className="grid gap-14 border-t border-rule py-14 lg:grid-cols-[3fr_2fr]">
        <section aria-labelledby="news-heading">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="news-heading" className="text-3xl">
              {t('Announcements')}
            </h2>
            <Link to="/info#announcements" className="link text-sm font-bold">
              {t('All announcements')}
            </Link>
          </div>
          {home.announcements.length === 0 ? (
            <p className="mt-4 text-muted">{t('There are no announcements right now.')}</p>
          ) : (
            <ul className="mt-6 space-y-7">
              {home.announcements.map((announcement) => (
                <li key={announcement.id}>
                  <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
                    <span className="tag">{t(ANNOUNCEMENT_CATEGORIES[announcement.category] ?? ANNOUNCEMENT_CATEGORIES.general)}</span>
                    <time dateTime={announcement.start_date}>{formatDate(announcement.start_date)}</time>
                  </p>
                  <h3 className="mt-1.5 text-xl">
                    <Link to={`/info#announcement-${announcement.id}`} className="hover:underline">
                      {announcement.title}
                    </Link>
                  </h3>
                  <p className="mt-1 line-clamp-2 max-w-prose">{announcement.content}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="departments-heading">
          <h2 id="departments-heading" className="text-3xl">
            {t('Departments')}
          </h2>
          <ul className="mt-5 divide-y divide-rule border-y border-rule">
            {home.departments.map((department) => (
              <li key={department.id}>
                <Link
                  to={`/departments/${department.code}`}
                  className="flex items-baseline justify-between gap-4 py-3 hover:underline"
                >
                  <span className="font-bold text-navy-900">{department.name}</span>
                  <span className="shrink-0 text-sm text-muted">{(codesByDepartment.get(department.id) ?? []).join(', ')}</span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-4">
            <Link to="/directory" className="link font-bold">
              {t('Campus offices and contacts')}
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
