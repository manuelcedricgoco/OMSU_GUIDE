import { Link, useParams } from 'react-router';
import { Breadcrumbs, Fact, ReportLink, SampleTag, SavedCopy, Section } from '../components/Bits.jsx';
import { Async } from '../components/States.jsx';
import { categoryLabel, formatNumber, termKey, termLabel } from '../lib/format.js';
import { useApi, useTitle } from '../lib/hooks.js';
import { t } from '../lib/i18n.js';

export default function Subject() {
  const { id } = useParams();
  const subject = useApi(`/subjects/${encodeURIComponent(id)}`);
  useTitle(subject.data ? `${subject.data.subject_code} ${subject.data.subject_name}` : t('Subject'));

  return (
    <div className="page">
      <Async result={subject} label={t('Loading subject')} notFoundTitle={t('Subject not found')}>
        {(s) => <SubjectDetails subject={s} savedAt={subject.savedAt} />}
      </Async>
    </div>
  );
}

function TextList({ title, items }) {
  if (!items?.length) return null;
  return (
    <Section title={title}>
      <ul className="reading list-disc space-y-1.5 pl-6">
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </Section>
  );
}

function SubjectLinks({ label, items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-2 text-sm">
      <span className="font-bold text-navy-900">{label}: </span>
      {items.map((item, position) => (
        <span key={item.id}>
          {position > 0 && ', '}
          <Link to={`/subjects/${item.id}`} className="link" title={item.subject_name}>
            {item.subject_code}
          </Link>
        </span>
      ))}
    </div>
  );
}

function SubjectDetails({ subject: s, savedAt }) {
  const hasSplit = Number(s.lecture_units) > 0 || Number(s.laboratory_units) > 0;
  return (
    <>
      <Breadcrumbs items={[{ to: '/subjects', label: t('Subjects') }, { label: s.subject_code }]} />
      <SavedCopy at={savedAt} className="mt-4" />
      <header className="mt-6">
        <p className="flex flex-wrap items-center gap-2 text-lg font-extrabold text-royal-600">
          {s.subject_code} <SampleTag show={s.is_sample} />
        </p>
        <h1 className="page-title mt-1 max-w-4xl">{s.subject_name}</h1>
        <dl className="mt-6 flex flex-wrap gap-x-10 gap-y-4 border-y border-rule py-5">
          <Fact label={t('Units')}>{formatNumber(s.units)}</Fact>
          {hasSplit && (
            <Fact label={t('Lecture and laboratory')}>
              {t('{lecture} lecture, {laboratory} laboratory', {
                lecture: formatNumber(s.lecture_units ?? 0),
                laboratory: formatNumber(s.laboratory_units ?? 0),
              })}
            </Fact>
          )}
          <Fact label={t('Category')}>{categoryLabel(s.category)}</Fact>
          {s.department && (
            <Fact label={t('Department')}>
              <Link className="link" to={`/departments/${s.department.code}`}>
                {s.department.name}
              </Link>
            </Fact>
          )}
        </dl>
      </header>

      <div className="mt-10 grid gap-14 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-10">
          {s.simplified_description && (
            <section aria-labelledby="plain-heading" className="plain-words">
              <h2 id="plain-heading" className="font-sans text-base font-bold text-navy-900">
                {t('In plain words')}
              </h2>
              <p className="reading mt-1">{s.simplified_description}</p>
              <p className="mt-2 text-xs text-muted">
                {t('A simplified explanation to help you understand the subject. It does not replace the official description.')}
              </p>
            </section>
          )}
          {s.description && (
            <Section title={t('Official description')}>
              <p className="reading whitespace-pre-line">{s.description}</p>
            </Section>
          )}
          <TextList title={t('What you should be able to do')} items={s.learning_outcomes} />
          <TextList title={t('Typical activities')} items={s.activities} />
          <TextList title={t('Sample projects')} items={s.sample_projects} />
          {s.skills?.length > 0 && (
            <Section title={t('Skills you will practice')}>
              <ul className="flex flex-wrap gap-2">
                {s.skills.map((skill) => (
                  <li key={skill} className="rounded-md bg-sky-100 px-3 py-1.5 font-bold text-navy-900">
                    {skill}
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>

        <aside>
          <Section title={t('Where this subject is taken')}>
            {s.curricula.length === 0 ? (
              <p className="text-muted">{t('This subject is not part of a published curriculum yet.')}</p>
            ) : (
              <ul className="space-y-6">
                {s.curricula.map((placement) => (
                  <li
                    key={`${placement.curriculum_version_id}-${placement.year_level}-${placement.semester}`}
                    className="border-t-2 border-navy-900 pt-3"
                  >
                    <p className="flex flex-wrap items-center gap-2 font-bold text-navy-900">
                      <Link className="hover:underline" to={`/programs/${placement.program.program_code}`}>
                        {placement.program.program_code}
                      </Link>
                      {placement.status === 'archived' && <span className="tag tag-muted">{t('Archived version')}</span>}
                    </p>
                    <p className="text-sm text-muted">{placement.version_name}</p>
                    <p className="mt-1">
                      <Link
                        className="link"
                        to={{
                          pathname: `/programs/${placement.program.program_code}/curriculum`,
                          search: `?version=${placement.curriculum_version_id}`,
                          hash: `#${termKey(placement.year_level, placement.semester)}`,
                        }}
                      >
                        {termLabel(placement.year_level, placement.semester)}
                      </Link>
                    </p>
                    <SubjectLinks label={t('Take first')} items={placement.prerequisites} />
                    <SubjectLinks label={t('Take at the same time')} items={placement.corequisites} />
                    <SubjectLinks label={t('Opens the way to')} items={placement.required_for} />
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <ReportLink type="subject" id={s.id} label={`${s.subject_code} ${s.subject_name}`} className="mt-10 inline-block" />
        </aside>
      </div>
    </>
  );
}
