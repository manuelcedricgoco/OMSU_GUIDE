import { Printer } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { ContactDetails, Fact, PageHeader, SampleTag, SavedCopy } from '../components/Bits.jsx';
import { PrintDisclaimer, PrintHeader } from '../components/Print.jsx';
import { EmptyState, Loading } from '../components/States.jsx';
import { useConfirm } from '../lib/confirm.js';
import {
  formatDate,
  formatList,
  formatNumber,
  formatSchoolYear,
  formatUnits,
  plural,
  semesterLabel,
  yearLabel,
} from '../lib/format.js';
import {
  GUIDE_PARTS,
  MAX_GUIDE_PROGRAMS,
  guideChecklist,
  guideCodes,
  readGuideDraft,
  saveGuideDraft,
} from '../lib/guide.js';
import { useApi, useApis, useSite, useTitle } from '../lib/hooks.js';
import { rich, t } from '../lib/i18n.js';

const programPath = (code) => `/programs/${encodeURIComponent(code)}`;
const sameCode = (a, b) => a.toLowerCase() === b.toLowerCase();

/** SRS Part XV, item 10: a printable guide to the programs a visitor is thinking about. */
export default function Guide() {
  useTitle(t('Program guide'));
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const codes = guideCodes(params.get('programs'));
  // Only there when the visitor came from the interest check in this tab; nothing about it is stored.
  const interests = location.state?.interests ?? null;
  const [draft, setDraft] = useState(readGuideDraft);
  const confirm = useConfirm();
  const site = useSite();
  const programs = useApi('/programs');
  const parts = new Set(draft.parts ?? GUIDE_PARTS.map((part) => part.id));

  useEffect(() => {
    saveGuideDraft(draft);
  }, [draft]);

  const update = (values) => setDraft((current) => ({ ...current, ...values }));

  function toggleProgram(code) {
    const chosen = codes.some((known) => sameCode(known, code)) ? codes.filter((known) => !sameCode(known, code)) : [...codes, code];
    setParams(chosen.length ? { programs: chosen.join(',') } : {}, { replace: true, state: location.state });
  }

  function togglePart(id) {
    const next = new Set(parts);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update({ parts: GUIDE_PARTS.map((part) => part.id).filter((part) => next.has(part)) });
  }

  async function clearDraft() {
    const sure = await confirm({
      title: t('Clear your name and notes?'),
      message: t('They are taken off the guide and out of this browser tab.'),
      confirmLabel: t('Clear them'),
      tone: 'danger',
    });
    if (sure) update({ name: '', notes: '' });
  }

  const choices = GUIDE_PARTS.filter((part) => part.id !== 'interests' || interests);
  return (
    <div className="page pb-10">
      <div className="no-print">
        <PageHeader
          title={t('Make your program guide')}
          intro={t(
            'Choose the programs you are thinking about. OMSU-GUIDE puts their subjects, careers and contacts on a few pages that you can print or keep as a PDF.',
          )}
        />
      </div>

      <div className="guide-layout mt-10 lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start lg:gap-10">
        <form
          className="no-print space-y-8 lg:sticky lg:top-[calc(var(--header-height,0px)+1rem)]"
          aria-label={t('What goes in your guide')}
          onSubmit={(event) => {
            event.preventDefault();
            window.print();
          }}
        >
          <fieldset>
            <legend className="field-label">{t('Programs')}</legend>
            <p className="field-hint">{t('Choose up to {count}.', { count: MAX_GUIDE_PROGRAMS })}</p>
            {programs.isPending ? (
              <Loading label={t('Loading programs')} className="py-4" />
            ) : programs.isError ? (
              <p className="field-error">{programs.error.message}</p>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {programs.data.map((program) => {
                  const checked = codes.some((code) => sameCode(code, program.program_code));
                  return (
                    <li key={program.id}>
                      <label className="flex items-start gap-2.5">
                        <input
                          type="checkbox"
                          className="check mt-0.5"
                          checked={checked}
                          disabled={!checked && codes.length >= MAX_GUIDE_PROGRAMS}
                          onChange={() => toggleProgram(program.program_code)}
                        />
                        <span>
                          <span className="font-bold text-navy-900">{program.program_code}</span>{' '}
                          <span className="text-sm">{program.program_name}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          <fieldset>
            <legend className="field-label">{t('What to put in')}</legend>
            <ul className="mt-3 space-y-2.5">
              {choices.map((part) => (
                <li key={part.id}>
                  <label className="flex items-start gap-2.5">
                    <input type="checkbox" className="check mt-0.5" checked={parts.has(part.id)} onChange={() => togglePart(part.id)} />
                    <span>{t(part.label)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>

          <div>
            <label htmlFor="guide-name" className="field-label">
              {t('Your name')}
            </label>
            <input
              id="guide-name"
              className="field"
              maxLength={80}
              autoComplete="name"
              value={draft.name ?? ''}
              onChange={(event) => update({ name: event.target.value })}
            />
            <p className="field-hint">
              {t('Optional. It is printed at the top, stays in this browser tab, and is not sent to OMSU-GUIDE.')}
            </p>
          </div>

          {parts.has('notes') && (
            <div>
              <label htmlFor="guide-notes" className="field-label">
                {t('Your notes')}
              </label>
              <textarea
                id="guide-notes"
                className="field"
                rows={5}
                maxLength={2000}
                value={draft.notes ?? ''}
                onChange={(event) => update({ notes: event.target.value })}
              />
              <p className="field-hint">{t('Questions to ask or dates to remember. Left empty, the guide has lines to write on.')}</p>
            </div>
          )}

          <div className="space-y-3">
            <button type="submit" className="btn btn-royal" disabled={codes.length === 0}>
              <Printer size={18} aria-hidden="true" /> {t('Print or save as PDF')}
            </button>
            <p className="field-hint">{t('To keep it as a file, choose Save as PDF where you pick the printer.')}</p>
            {(draft.name || draft.notes) && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={clearDraft}>
                {t('Clear name and notes')}
              </button>
            )}
          </div>
        </form>

        <div className="mt-12 min-w-0 lg:mt-0">
          {codes.length === 0 ? (
            <div className="no-print">
              <EmptyState title={t('Choose a program to begin')}>
                {t('Your guide appears here as you choose, just as it will print.')}
              </EmptyState>
            </div>
          ) : (
            <GuideSheet codes={codes} parts={parts} draft={draft} interests={interests} site={site.data} />
          )}
        </div>
      </div>
    </div>
  );
}

function GuideSheet({ codes, parts, draft, interests, site }) {
  const name = draft.name?.trim();
  const extras = (parts.has('interests') && interests) || parts.has('checklist') || parts.has('notes');
  return (
    <article className="guide-sheet" aria-label={t('Your program guide')}>
      <PrintHeader
        site={site}
        title={t('Program guide')}
        lines={[name && t('Prepared for {name}', { name }), t('Made on {date}', { date: formatDate(new Date()) })]}
      />
      {codes.map((code, index) => (
        <GuideProgram key={code.toLowerCase()} code={code} parts={parts} next={index > 0} />
      ))}
      {extras && (
        <div className="guide-extras">
          {parts.has('interests') && interests && <GuideInterests result={interests} />}
          {parts.has('checklist') && <GuideChecklist codes={codes} />}
          {parts.has('notes') && <GuideNotes notes={draft.notes} />}
        </div>
      )}
      <PrintDisclaimer site={site} address={window.location.host} className="mt-12" />
    </article>
  );
}

function GuidePart({ title, children }) {
  return (
    <section className="guide-part">
      <h3 className="text-xl">{title}</h3>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  );
}

function GuideProgram({ code, parts, next }) {
  const path = programPath(code);
  const program = useApi(path);
  const curriculum = useApi(`${path}/curriculum`, undefined, { enabled: Boolean(program.data) });

  if (program.isPending) return <Loading label={t('Loading {program}', { program: code })} className="no-print" />;
  if (program.isError) {
    return (
      <p className="no-print mt-8 text-muted">
        {program.error.status === 404 ? t('{program} was not found. It may have been renamed or removed.', { program: code }) : program.error.message}
      </p>
    );
  }

  const p = program.data;
  const c = curriculum.data;
  const about = p.overview || p.educational_focus || p.objectives?.length > 0 || p.skills?.length > 0;
  return (
    <section aria-labelledby={`guide-${p.id}`} className={`guide-program ${next ? 'guide-next' : ''}`}>
      <p className="font-extrabold text-royal-600">
        {p.program_code} <SampleTag show={p.is_sample} />
      </p>
      <h2 id={`guide-${p.id}`} className="mt-0.5 text-3xl">
        {p.program_name}
      </h2>
      {p.department && <p className="mt-1">{p.department.name}</p>}
      <SavedCopy at={program.savedAt ?? curriculum.savedAt} className="mt-3 text-sm" />
      <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-3 border-y border-rule py-4">
        <Fact label={t('Length')}>{plural(p.duration_years, 'year')}</Fact>
        {c && <Fact label={t('Total units')}>{formatNumber(c.total_units)}</Fact>}
        {c && <Fact label={t('Subjects')}>{formatNumber(c.subject_count)}</Fact>}
      </dl>

      {parts.has('about') && about && (
        <GuidePart title={t('About the program')}>
          {p.overview && <p className="whitespace-pre-line">{p.overview}</p>}
          {p.educational_focus && (
            <>
              <h4 className="pt-1 font-sans text-base font-bold text-navy-900">{t('What you will focus on')}</h4>
              <p className="whitespace-pre-line">{p.educational_focus}</p>
            </>
          )}
          {p.objectives?.length > 0 && (
            <>
              <h4 className="pt-1 font-sans text-base font-bold text-navy-900">{t('Program goals')}</h4>
              <ul className="list-disc space-y-1 pl-5">
                {p.objectives.map((objective) => (
                  <li key={objective}>{objective}</li>
                ))}
              </ul>
            </>
          )}
          {p.skills?.length > 0 && (
            <>
              <h4 className="pt-1 font-sans text-base font-bold text-navy-900">{t('Skills you will build')}</h4>
              <p>{formatList(p.skills)}</p>
            </>
          )}
        </GuidePart>
      )}

      {parts.has('admission') && p.admission_requirements && (
        <GuidePart title={t('Admission requirements')}>
          <p className="whitespace-pre-line">{p.admission_requirements}</p>
          <p className="text-sm text-muted">
            {rich('Requirements can change each school year. Confirm them with the <a>Admission Office</a> before you apply.', {
              a: (text) => text,
            })}
          </p>
        </GuidePart>
      )}

      {parts.has('curriculum') && (
        <GuidePart title={t('Curriculum, term by term')}>
          <GuideCurriculum result={curriculum} />
        </GuidePart>
      )}

      {parts.has('careers') && (p.career_overview || p.careers?.length > 0) && (
        <GuidePart title={t('Careers')}>
          {p.career_overview && <p>{p.career_overview}</p>}
          <ul className="space-y-2">
            {p.careers.map((career) => (
              <li key={career.id}>
                <span className="font-bold text-navy-900">{career.career_title}</span>
                {career.description && <span className="block text-sm">{career.description}</span>}
                {career.is_regulated && <span className="block text-sm text-muted">{career.regulation_note || t('License required')}</span>}
              </li>
            ))}
          </ul>
        </GuidePart>
      )}

      {parts.has('contact') && p.department && (
        <GuidePart title={t('Who to contact')}>
          <p className="font-bold text-navy-900">{p.department.name}</p>
          <ContactDetails location={p.department.location} email={p.department.contact_email} phone={p.department.contact_number} />
        </GuidePart>
      )}
    </section>
  );
}

function GuideCurriculum({ result }) {
  if (result.isPending) return <Loading label={t('Loading curriculum')} className="no-print py-4" />;
  if (result.isError) {
    return (
      <p className="text-muted">
        {result.error.status === 404
          ? t('The curriculum for this program has not been published on OMSU-GUIDE yet. Ask the department for the current list of subjects.')
          : result.error.message}
      </p>
    );
  }
  const { version, years } = result.data;
  return (
    <>
      <p className="text-sm text-muted">
        {version.version_name}. {t('Effective {year}', { year: formatSchoolYear(version.effective_school_year) })}{' '}
        <SampleTag show={version.is_sample} />
      </p>
      {years.map((year) => (
        <div key={year.year_level} className="guide-year">
          <h4 className="flex items-baseline justify-between gap-4 border-b border-navy-900 pb-1 text-lg">
            <span>{yearLabel(year.year_level)}</span>
            <span className="font-sans text-sm font-bold">{formatUnits(year.total_units)}</span>
          </h4>
          {year.terms.map((term) => (
            <table key={term.semester} className="guide-table">
              <caption>
                {semesterLabel(term.semester)}, {formatUnits(term.total_units)}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="w-24">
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
                  <tr key={subject.entry_id}>
                    <td className="font-bold whitespace-nowrap text-navy-900">{subject.subject_code}</td>
                    <td>
                      {subject.subject_name}
                      {subject.prerequisites.length > 0 && (
                        <span className="block text-xs text-muted">
                          {t('Take first: {subjects}', { subjects: subject.prerequisites.map((item) => item.subject_code).join(', ') })}
                        </span>
                      )}
                    </td>
                    <td className="text-right tabular-nums">{formatNumber(subject.units)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
        </div>
      ))}
    </>
  );
}

function GuideInterests({ result }) {
  return (
    <GuidePart title={t('Your interest check results')}>
      {result.note && <p className="text-sm text-muted">{t(result.note)}</p>}
      {result.matches?.length > 0 && (
        <ol className="list-decimal space-y-1 pl-5">
          {result.matches.slice(0, 5).map((match) => (
            <li key={match.program_id}>
              <span className="font-bold text-navy-900">{match.program_name}</span>{' '}
              {t('{percent}% match', { percent: match.match })}
            </li>
          ))}
        </ol>
      )}
      {result.interests?.length > 0 && (
        <p className="text-sm">
          {t('Your interests: {interests}', {
            interests: formatList(result.interests.map((interest) => `${interest.name} (${interest.share}%)`)),
          })}
        </p>
      )}
    </GuidePart>
  );
}

function GuideChecklist({ codes }) {
  const programs = useApis(codes.map(programPath))
    .map((result) => result.data)
    .filter(Boolean);
  return (
    <GuidePart title={t('Before you apply')}>
      <ul className="guide-checklist">
        {guideChecklist(programs).map((item) => (
          <li key={item}>
            <span className="guide-box" aria-hidden="true" />
            {item}
          </li>
        ))}
      </ul>
    </GuidePart>
  );
}

function GuideNotes({ notes }) {
  const text = notes?.trim();
  return (
    <GuidePart title={t('Your notes')}>
      {text ? (
        <p className="whitespace-pre-line">{text}</p>
      ) : (
        <div aria-hidden="true">
          {Array.from({ length: 6 }, (_, line) => (
            <div key={line} className="guide-line" />
          ))}
        </div>
      )}
    </GuidePart>
  );
}
